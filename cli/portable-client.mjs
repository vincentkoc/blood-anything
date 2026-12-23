import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ensure,
  digest,
  scratch,
  write,
  run,
  requireExecutable,
} from "./system.mjs";
import { stable } from "./gate.mjs";
import { bindingFiles, bundleContract } from "./deliver.mjs";
import { outcome } from "./outcomes.mjs";

export function clientNames(result) {
  const files = ["index.mjs", "contract.json", "runner"];
  if (outcome(result)) files.push("outcomes.mjs");
  return files;
}

export function clientPin(approval) {
  const contract = bundleContract(approval);
  const files = Object.fromEntries(
    Object.entries(bindingFiles(contract)).map(([key, bytes]) => [
      key,
      digest(bytes),
    ]),
  );
  return {
    ...files,
    "contract.json": digest(JSON.stringify(contract, null, 2) + "\n"),
    runner: contract.binary_sha256,
  };
}

// Import the actual distributed client in a fresh process, including its normal
// argument and response validation. Keep the sample out of command arguments.
const check = [
  'import { batch, port } from "./index.mjs";',
  'import { readFileSync } from "node:fs";',
  'import assert from "node:assert/strict";',
  'const calls = JSON.parse(readFileSync(0, "utf8"));',
  "const values = batch(calls);",
  "assert.deepEqual(port(...calls[0]), values[0]);",
  "process.stdout.write(JSON.stringify(values));",
].join("\n");

export function replayClient(doc, client) {
  ensure(
    doc.scope === "gate" && doc.client,
    "client verification needs a contract saved after a passing gate",
  );
  return scratch((cwd) => {
    // Only a fixed list of verified regular files enters the temporary directory.
    for (const name of clientNames(doc.result)) {
      const path = join(client, name);
      ensure(
        lstatSync(path).isFile(),
        "expected a regular bundle file: " + name,
      );
      if (name === "runner") requireExecutable(path);
      const data = readFileSync(path);
      ensure(
        digest(data) === doc.client[name],
        "export changed since approval: " + name,
      );
      write(join(cwd, name), data, name === "runner" ? 0o700 : 0o600);
    }
    const evaluate = (rows) =>
      JSON.parse(
        run(process.execPath, ["--input-type=module", "--eval", check], {
          cwd,
          input: JSON.stringify(rows),
          quiet: true,
        }).toString(),
      );
    const actual = evaluate(doc.calls);
    stable(evaluate, doc.calls, actual, "exported client");
    return actual;
  });
}
