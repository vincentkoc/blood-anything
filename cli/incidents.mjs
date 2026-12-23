import { lstatSync } from "node:fs";
import { join } from "node:path";
import { load, lockedSync } from "./workspace.mjs";
import { retain } from "./regressions.mjs";
import { inputs, results } from "./contract.mjs";
import { ensure, save, readJson } from "./system.mjs";

function marker(dir, hash) {
  ensure(/^[0-9a-f]{64}$/.test(hash), "invalid port fingerprint");
  const state = join(dir, ".blood");
  const info = lstatSync(state, { throwIfNoEntry: false });
  ensure(!info || info.isDirectory(), "invalid runner directory");
  return join(state, "shadow-" + hash + ".json");
}

// No user arguments or answers. An additional seed cannot undo a real mismatch.
export function shadowMismatch(dir, report, example, kind = "shadow_mismatch") {
  save(marker(dir, report.port_sha256), {
    schema: 1,
    kind,
    gate_id: report.gate_id,
  });
  if (!example) return;
  lockedSync(dir, () => {
    const target = load(dir);
    ensure(
      readJson(join(dir, "gate.json")).gate_id === report.gate_id &&
        target.hashes.baseline_sha256 === report.baseline_sha256,
      "approval changed during shadow comparison",
    );
    inputs([example.args], target, target.int_range);
    results([example.expected], 1, target.result);
    retain(
      target,
      { first_mismatch: example },
      [example.args],
      [example.expected],
    );
  });
}

export function checkShadow(dir, portHash) {
  ensure(
    !lstatSync(marker(dir, portHash), { throwIfNoEntry: false }),
    "shadow mismatch or error on this implementation. Disable the route, repair the port and gate again.",
  );
}
