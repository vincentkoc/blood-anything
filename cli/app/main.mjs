import { inspectApp, inspectionFlags } from "./inspect.mjs";
import { exportApp } from "./export.mjs";
import { convertApp } from "./convert.mjs";
import { convertHttpApp } from "./convert-http.mjs";
import { verifier } from "../verifier.mjs";
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { save, write, ensure, scratchAsync } from "../system.mjs";
import { locked, fileHash } from "../workspace.mjs";
import { differences, observeCli } from "./cases.mjs";
import { recheck } from "../recheck.mjs";
import {
  loadApp,
  recordApp,
  checkOriginal,
  compareOriginal,
} from "./record.mjs";
import { serve } from "./server.mjs";
import { observeHttp } from "./http.mjs";
import { integer } from "../probes.mjs";
import { buildApp, packageInputs } from "./build.mjs";

function candidate(flags, temp) {
  if (flags.package) return buildApp(temp, flags.package);
  const path = realpathSync(flags.binary);
  ensure(lstatSync(path).isFile(), "expected a regular binary");
  return { path, binary_sha256: fileHash(path) };
}

async function inspect(target, flags, gate) {
  const { spec, cwd, expected, dir } = target;
  if (flags.port !== undefined) {
    ensure(
      spec.kind === "http" && !flags.package && !flags.binary,
      "select one HTTP --port",
    );
    const port = integer(flags.port, "--port", 1, 65535);
    ensure(port !== spec.port, "candidate port must differ from the original");
    if (gate) await checkOriginal(target);
    const responses = await observeHttp(spec, port);
    ensure(
      loadApp(dir).recording_sha256 === target.recording_sha256,
      "app recording changed during replay",
    );
    return {
      schema: 1,
      kind: spec.kind,
      recording_sha256: target.recording_sha256,
      original_rechecked: gate,
      candidate: "loopback",
      ...differences(expected, responses),
    };
  }
  ensure(
    [flags.package, flags.binary].filter(Boolean).length === 1,
    "select exactly one of --package or --binary",
  );
  if (gate) await checkOriginal(target);
  return scratchAsync(async (temp) => {
    const built = candidate(flags, temp);
    const { path, binary_sha256, compiler, sources, entry } = built;
    ensure(
      spec.kind !== "cli" || resolve(cwd, spec.command[0]) !== path,
      "candidate must differ from the original command",
    );
    const actual =
      spec.kind === "http"
        ? await serve(path, spec, cwd)
        : observeCli(spec, cwd, [path]);
    ensure(
      fileHash(path) === binary_sha256,
      "app binary changed during replay",
    );
    if (flags.package) {
      const current = packageInputs(flags.package);
      ensure(
        isDeepStrictEqual(current.sources, sources) && current.entry === entry,
        "application package changed during replay",
      );
    }
    ensure(
      loadApp(dir).recording_sha256 === target.recording_sha256,
      "app recording changed during replay",
    );
    const result = differences(expected, actual);
    const report = {
      schema: 1,
      kind: spec.kind,
      recording_sha256: target.recording_sha256,
      original_rechecked: gate,
      candidate: flags.package ? "package" : "binary",
      binary_sha256,
      compiler,
      sources,
      entry,
      ...result,
    };
    if (gate && flags.package && result.status === "PASS") {
      const runtime = join(dir, ".blood");
      if (!lstatSync(runtime, { throwIfNoEntry: false }))
        mkdirSync(runtime, { mode: 0o700 });
      ensure(
        lstatSync(runtime).isDirectory(),
        "invalid application runtime directory",
      );
      write(join(runtime, "app"), built.binary, 0o700);
    }
    return report;
  });
}

export function checkApp(dir, flags, gate) {
  return locked(dir, async () => {
    if (!gate) return inspect(loadApp(dir), flags, false);
    const file = join(dir, "app-gate.json");
    const start = { schema: 1, gate_id: randomUUID() };
    save(file, { ...start, status: "RUNNING" });
    try {
      const result = {
        ...start,
        verifier_id: verifier().verifier_id,
        ...(await inspect(loadApp(dir), flags, true)),
      };
      save(file, result);
      if (result.status === "PASS" && result.candidate === "package")
        save(join(dir, ".blood", "app-approval.json"), {
          gate_id: result.gate_id,
          receipt_sha256: fileHash(file),
        });
      return result;
    } catch (e) {
      save(file, { ...start, status: "ERROR", error: e.message });
      throw e;
    }
  });
}

export async function app([operation, path, output], flags = {}) {
  if (operation === "inspect") {
    ensure(
      !output &&
        ["binary", "port", "package"].every((k) => flags[k] === undefined),
      "use app inspect DIR with inspection filters only",
    );
    return inspectApp(path, flags);
  }
  ensure(
    Object.keys(inspectionFlags).every((k) => flags[k] === undefined),
    "filters require app inspect",
  );
  if (operation === "drift") {
    ensure(
      !output &&
        ["binary", "package", "port"].every((k) => flags[k] === undefined),
      "use app drift DIR",
    );
    return locked(path, () =>
      recheck(path, "app", () => compareOriginal(loadApp(path))),
    );
  }
  if (operation === "convert" || operation === "convert-http") {
    ensure(
      output && !flags.package && !flags.binary && flags.port === undefined,
      "use app " +
        operation +
        " ENTRY NEW_DIR [--name NAME] [--cases MANIFEST]",
    );
    const runConvert =
      operation === "convert-http" ? convertHttpApp : convertApp;
    return runConvert(path, output, { name: flags.name, cases: flags.cases });
  }
  ensure(
    flags.name === undefined && flags.cases === undefined,
    "--name and --cases require app convert or app convert-http",
  );
  if (operation === "record" || operation === "export") {
    ensure(
      output && !flags.package && !flags.binary && flags.port === undefined,
      "use app record MANIFEST NEW_DIR or app export DIR NEW_DIR",
    );
    return operation === "record"
      ? recordApp(path, output)
      : exportApp(path, output);
  }
  ensure(
    !output && ["replay", "gate"].includes(operation),
    "use app convert, record, inspect, drift, replay, gate or export",
  );
  return checkApp(path, flags, operation === "gate");
}

export const appCommands = {
  app: [
    "OP SOURCE_OR_DIR [NEW_DIR]",
    "Convert, record, inspect, check drift, replay, gate or export a CLI or HTTP app.",
    {
      ...inspectionFlags,
      name: {
        type: "string",
        description: "Application namespace for app convert (default app)",
      },
      cases: {
        type: "string",
        description: "CLI manifest to verify the converted binary against",
      },
      package: {
        type: "string",
        description:
          "Build a self-contained Blood package or composed workspace",
      },
      port: {
        type: "string",
        description: "Existing HTTP candidate on a distinct loopback port",
      },
      binary: { type: "string", description: "Compare a prebuilt executable" },
    },
    app,
  ],
};
