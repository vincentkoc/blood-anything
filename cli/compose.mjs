import { existsSync, lstatSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  digest,
  ensure,
  newDirectory,
  readJson,
  save,
  scratch,
  write,
} from "./system.mjs";
import { approved } from "./gate.mjs";
import { objectHash, readUtf8, fileHash } from "./workspace.mjs";
import { wireContract } from "./deliver.mjs";
import { compile } from "./native.mjs";
import { sourceFiles, checkConsumer, dependency } from "./library.mjs";

function packageName(name) {
  ensure(
    /^[a-z][a-z0-9_]*$/.test(name) &&
      !["std", "replay", "bin", "runner"].includes(name),
    "use a lowercase package identifier without hyphens or reserved names",
  );
}

export function approvedBatch(root) {
  ensure(!existsSync(join(root, ".writer")), "batch has an active writer");
  const report = readJson(join(root, "batch.json")),
    lock = readJson(join(root, "manifest.lock.json"));
  ensure(
    lock.schema === 1 &&
      report.schema === 1 &&
      report.lock_sha256 === objectHash(lock) &&
      report.status === "PASS" &&
      report.passed > 0 &&
      report.passed === lock.units.length &&
      report.units.length === lock.units.length,
    "expected a complete passing batch; run batch --resume",
  );
  return lock.units.map((unit, i) => {
    packageName(unit.id);
    const item = report.units[i];
    const directory = join(root, unit.id);
    ensure(
      lstatSync(directory).isDirectory(),
      "expected a regular unit directory",
    );
    const approval = approved(directory);
    ensure(
      approval.target.batch_input_sha256 === unit.inputs_sha256 &&
        approval.report.gate_id === item.gate_id &&
        item.id === unit.id &&
        item.status === "PASS" &&
        approval.report.seed === unit.seed &&
        approval.report.requested_per_group >= unit.count,
      "batch evidence changed; run batch --resume",
    );
    return { name: unit.id, approval };
  });
}

function output(root, files) {
  for (const [path, data] of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true, mode: 0o700 });
    write(join(root, path), data);
  }
}

export function compose([root, entry, dest], { name = "app" } = {}) {
  packageName(name);
  ensure(
    !lstatSync(dest, { throwIfNoEntry: false }),
    "destination already exists",
  );
  const units = approvedBatch(root);
  const names = units.map((unit) => unit.name);
  ensure(
    new Set([...names, name]).size === names.length + 1,
    "package name collision",
  );
  const code = readUtf8(entry);
  const files = new Map(),
    contracts = [];
  for (const { name: id, approval } of units) {
    const source = sourceFiles(id, approval.target);
    const matched = checkConsumer(id, source, approval);
    for (const [file, data] of Object.entries(source))
      files.set(join(id, file), data);
    contracts.push({
      ...wireContract(approval),
      entry: id + ".port",
      consumer_matches: matched,
    });
  }
  files.set(
    "workspace.blood",
    "Workspace { members: " + JSON.stringify([...names, name]) + " }\n",
  );
  files.set(join(name, "main.blood"), code);
  files.set(
    join(name, "package.blood"),
    'Package {\n    name: "' +
      name +
      '"\n    entry: "' +
      name +
      '.main"\n    deps: [' +
      names.map(dependency).join(", ") +
      "]\n}\n",
  );
  const built = scratch((temp) => {
    output(temp, files);
    return compile(temp, { entry: name + ".main" });
  });
  ensure(
    contracts.every((c) => c.compiler === built.compiler),
    "compiler changed since verification",
  );
  ensure(
    fileHash(entry) === digest(code) &&
      isDeepStrictEqual(
        approvedBatch(root).map((u) => u.approval.report.gate_id),
        contracts.map((c) => c.gate_id),
      ),
    "inputs changed during composition",
  );
  const contract = {
    schema: 1,
    entry: name + ".main",
    libraries: contracts,
    compiler: built.compiler,
    binary_sha256: built.binary_sha256,
    platform: process.platform,
    arch: process.arch,
    files: Object.fromEntries(
      [...files].map(([key, data]) => [key, digest(data)]),
    ),
    scope:
      "Libraries replayed and application compiled. Compare application fixtures before rollout.",
  };
  newDirectory(dest);
  output(dest, files);
  mkdirSync(join(dest, "bin"), { mode: 0o700 });
  write(join(dest, "bin", name), built.binary, 0o700);
  save(join(dest, "contract.json"), contract);
  return { status: "BUILT", directory: dest, ...contract };
}

export const composeCommands = {
  compose: [
    "BATCH_DIR MAIN_BLOOD NEW_DIR",
    "Build independent Blood libraries and a reviewed application entry point",
    {
      name: {
        type: "string",
        description: "Application namespace (default app)",
      },
    },
    compose,
  ],
};
