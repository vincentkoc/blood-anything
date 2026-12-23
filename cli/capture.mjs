import { lstatSync, realpathSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { inspectFile } from "./plan.mjs";
import { capture, fileHash } from "./workspace.mjs";
import { sourceSnapshot, verifyFiles } from "./dependencies.mjs";
import { inputs, results, header } from "./contract.mjs";
import { observe } from "./observe.mjs";
import { ensure } from "./system.mjs";

export async function captureCases([file, name, script, dest]) {
  ensure(
    !lstatSync(dest, { throwIfNoEntry: false }),
    "choose a new cases file",
  );
  const source = realpathSync(file);
  const info = await inspectFile(source, name);
  const snapshot = await sourceSnapshot(source);
  const { rows, expected, workload_snapshot, workload_file } = await capture(
    script,
    source,
    name,
  );
  const types = inputs(rows, info.shape);
  ensure(
    types.length === info.arity,
    "workload arity differs from selected function",
  );
  const result = results(expected, rows.length, info.shape?.result);
  const actual = observe(source, name, rows, { types, result });
  ensure(
    isDeepStrictEqual(expected, actual),
    "traced answers differ from a fresh run",
  );
  ensure(fileHash(source) === info.sha256, "source changed during capture");
  verifyFiles(source, snapshot);
  verifyFiles(workload_file, workload_snapshot);
  writeFileSync(dest, JSON.stringify(rows, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  return {
    schema: 1,
    status: "CAPTURED",
    language: info.language,
    signature: header({ types, result }),
    calls: rows.length,
    distinct: new Set(rows.map((r) => JSON.stringify(r))).size,
    scope:
      "Argument arrays only. Review and keep the file private. No port has been approved.",
  };
}

export const captureCommands = {
  capture: [
    "SOURCE FUNCTION SCRIPT NEW_CASES",
    "Save verified input rows from a trusted Python or ESM workload",
    {},
    captureCases,
  ],
};
