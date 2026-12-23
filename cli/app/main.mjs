import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { save, write, ensure, scratchAsync } from "../system.mjs";
import { locked, fileHash } from "../workspace.mjs";
import { differences, observeCli } from "./cases.mjs";
import { loadApp, recordApp, checkOriginal } from "./record.mjs";
import { buildApp, packageInputs } from "./build.mjs";

function candidate(flags, temp) {
  if (flags.package) return buildApp(temp, flags.package);
  const path = realpathSync(flags.binary);
  ensure(lstatSync(path).isFile(), "expected a regular binary");
  return { path, binary_sha256: fileHash(path) };
}

async function inspect(target, flags, gate) {
  const { spec, cwd, expected, dir } = target;
  ensure(
    [flags.package, flags.binary].filter(Boolean).length === 1,
    "select exactly one of --package or --binary",
  );
  if (gate) await checkOriginal(target);
  return scratchAsync(async (temp) => {
    const built = candidate(flags, temp);
    const { path, binary_sha256, compiler, sources, entry } = built;
    ensure(
      resolve(cwd, spec.command[0]) !== path,
      "candidate must differ from the original command",
    );
    const actual = observeCli(spec, cwd, [path]);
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
        ...(await inspect(loadApp(dir), flags, true)),
      };
      save(file, result);
      return result;
    } catch (e) {
      save(file, { ...start, status: "ERROR", error: e.message });
      throw e;
    }
  });
}

export async function app([operation, path, output], flags = {}) {
  if (operation === "record") {
    ensure(
      output && !flags.package && !flags.binary,
      "use app record MANIFEST NEW_DIR",
    );
    return recordApp(path, output);
  }
  ensure(
    !output && ["replay", "gate"].includes(operation),
    "use app record, replay or gate",
  );
  return checkApp(path, flags, operation === "gate");
}

export const appCommands = {
  app: [
    "OP SOURCE_OR_DIR [NEW_DIR]",
    "Record, replay or gate a whole app. Use app record MANIFEST NEW_DIR, then app gate DIR.",
    {
      package: {
        type: "string",
        description:
          "Build a self-contained Blood package or composed workspace",
      },
      binary: { type: "string", description: "Compare a prebuilt executable" },
    },
    app,
  ],
};
