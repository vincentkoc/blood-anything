// Oracle-guided repair loop that feeds gate failures/diagnostics to an external command.
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { gate } from "./gate.mjs";
import { ensure, save, scratchAsync } from "./system.mjs";

function parseMaxRounds(raw) {
  const value = raw === undefined ? 3 : Number(raw);
  ensure(
    Number.isInteger(value) && value >= 1 && value <= 10,
    "--max-rounds must be an integer between 1 and 10",
  );
  return value;
}

function invokeRepair(command, env) {
  const result = spawnSync("/bin/sh", ["-c", command], {
    env: { ...process.env, ...env },
    encoding: "utf8",
    timeout: 300000,
  });
  ensure(!result.error, "repair command failed: " + result.error?.message);
  ensure(
    result.status === 0,
    "repair command exited " +
      (result.signal ?? result.status) +
      (result.stderr?.trim() ? ": " + result.stderr.trim().slice(-500) : ""),
  );
}

export async function repair([dir], flags = {}) {
  const cmd = flags.cmd;
  ensure(
    typeof cmd === "string" && cmd.trim().length > 0,
    "--cmd requires a shell command that edits port.blood",
  );
  const maxRounds = parseMaxRounds(flags["max-rounds"]);
  const workspace = resolve(dir);
  const portPath = join(workspace, "port.blood");
  const gateFlags = {};
  if (flags.seed !== undefined) gateFlags.seed = flags.seed;
  if (flags.count !== undefined) gateFlags.count = flags.count;

  const history = [];
  let last = null;
  for (let round = 1; round <= maxRounds; round++) {
    let outcome;
    try {
      outcome = await gate(workspace, gateFlags);
    } catch (error) {
      outcome = { status: "ERROR", error: error.message };
    }
    last = outcome;
    history.push({
      round,
      status: outcome.status,
      ...(outcome.matched !== undefined ? { matched: outcome.matched } : {}),
      ...(outcome.total !== undefined ? { total: outcome.total } : {}),
      ...(outcome.error ? { error: outcome.error } : {}),
    });
    if (outcome.status === "PASS") {
      return {
        status: "PASS",
        mode: "repair",
        rounds: round,
        history,
        gate: outcome,
      };
    }
    if (round === maxRounds) break;
    await scratchAsync(async (tmp) => {
      const packetPath = join(tmp, "packet.json");
      save(packetPath, {
        schema: 1,
        round,
        max_rounds: maxRounds,
        status: outcome.status,
        workspace,
        port_path: portPath,
        ...(outcome.error ? { compiler_error: outcome.error } : {}),
        ...(outcome.first_mismatch
          ? { first_mismatch: outcome.first_mismatch }
          : {}),
        ...(outcome.matched !== undefined ? { matched: outcome.matched } : {}),
        ...(outcome.total !== undefined ? { total: outcome.total } : {}),
        ...(outcome.groups ? { groups: outcome.groups } : {}),
        ...(outcome.seed !== undefined ? { seed: outcome.seed } : {}),
        ...(outcome.requested_per_group !== undefined
          ? { count: outcome.requested_per_group }
          : {}),
      });
      invokeRepair(cmd, {
        BLOOD_REPAIR_PACKET: packetPath,
        BLOOD_REPAIR_PORT: portPath,
        BLOOD_REPAIR_DIR: workspace,
        BLOOD_REPAIR_ROUND: String(round),
      });
    });
  }
  return {
    status: "FAIL",
    mode: "repair",
    rounds: maxRounds,
    history,
    last,
  };
}

export const repairCommands = {
  repair: [
    "DIR",
    "Run gate and invoke --cmd with failure diagnostics until parity passes",
    {
      cmd: {
        type: "string",
        description:
          "Shell command invoked with BLOOD_REPAIR_PACKET and BLOOD_REPAIR_PORT",
      },
      "max-rounds": {
        type: "string",
        description: "Maximum gate attempts, 1-10 (default 3)",
      },
      seed: { type: "string", description: "Probe seed passed to gate" },
      count: {
        type: "string",
        description: "Probes per group passed to gate",
      },
    },
    ([dir], flags) => repair([dir], flags),
  ],
};
