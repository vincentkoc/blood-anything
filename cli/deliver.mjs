import { readFileSync } from "node:fs";
import { join } from "node:path";
import { outcome } from "./outcomes.mjs";
import { approved } from "./gate.mjs";
import { digest, ensure, root, save, write, newDirectory } from "./system.mjs";
import { inputs } from "./contract.mjs";
import { readRows } from "./workspace.mjs";
import { replay } from "./native.mjs";

export function call(dir, rows, gateId) {
  const { target, path, report } = approved(dir);
  ensure(
    !gateId || report.gate_id === gateId,
    "gate changed; review and enable again",
  );
  inputs(rows, target, target.int_range);
  const outputs = replay(path, rows, target.result);
  ensure(
    approved(dir).report.gate_id === report.gate_id,
    "gate changed during call",
  );
  return outputs;
}

export function wireContract({ target, report }) {
  return {
    schema: outcome(target.result) ? 2 : 1,
    inputs: target.types,
    result: target.result,
    int_range: target.int_range,
    compiler: report.compiler,
    gate_id: report.gate_id,
  };
}

export function bundleContract(approval) {
  return {
    ...wireContract(approval),
    binary_sha256: approval.report.binary_sha256,
    platform: process.platform,
    arch: process.arch,
  };
}

export function bindingFiles(contract) {
  const files = {
    "index.mjs": readFileSync(join(root, "blood_anything", "binding.mjs")),
  };
  if (contract.schema === 2)
    files["outcomes.mjs"] = readFileSync(
      new URL("./outcomes.mjs", import.meta.url),
    );
  return files;
}

export function bundle(dir, destination) {
  const approval = approved(dir);
  const data = readFileSync(approval.path);
  const contract = bundleContract(approval);
  const bindings = bindingFiles(contract);
  ensure(
    digest(data) === contract.binary_sha256 &&
      approved(dir).report.gate_id === contract.gate_id,
    "runner changed during export",
  );
  newDirectory(destination);
  write(join(destination, "runner"), data, 0o700);
  for (const [name, bytes] of Object.entries(bindings))
    write(join(destination, name), bytes);
  save(join(destination, "contract.json"), contract);
  return { status: "EXPORTED", directory: destination, ...contract };
}

export const deliverCommands = {
  call: [
    "DIR CASES",
    "Run a JSON batch on the current approved executable",
    {},
    ([dir, file]) => ({ status: "OK", results: call(dir, readRows(file)) }),
  ],
  export: [
    "DIR DEST",
    "Create a host-native runner with a standalone Node binding",
    {},
    ([dir, dest]) => bundle(dir, dest),
  ],
};
