import { mkdirSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { approved, stable } from "./gate.mjs";
import { wireContract } from "./deliver.mjs";
import { compile, harness, replay } from "./native.mjs";
import {
  digest,
  ensure,
  newDirectory,
  save,
  scratch,
  write,
} from "./system.mjs";

export function sourceFiles(name, target) {
  ensure(
    /^[a-z][a-z0-9_]*$/.test(name) && !["std", "replay"].includes(name),
    "expected a lowercase Blood package name other than std or replay",
  );
  return {
    "package.blood":
      'Package { name: "' + name + '", version: "0.1.0", caps: [] }\n',
    "lib.blood": "namespace " + name + "\n\n" + target.code,
  };
}

export function dependency(name) {
  return (
    'Dep { name: "' +
    name +
    '", source: .Path { path: "../' +
    name +
    '" }, caps: [] }'
  );
}

export function installSource(dest, files) {
  newDirectory(dest);
  for (const [path, content] of Object.entries(files))
    write(join(dest, path), content);
}

export function checkConsumer(name, files, approval) {
  const { target, calls, expected, report } = approval;
  return scratch((root) => {
    installSource(join(root, name), files);
    const driver = join(root, "replay");
    mkdirSync(driver);
    write(
      join(root, "workspace.blood"),
      'Workspace { members: ["' + name + '", "replay"] }\n',
    );
    write(
      join(driver, "package.blood"),
      'Package {\n    name: "replay"\n    entry: "replay.main"\n    deps: [' +
        dependency(name) +
        "]\n}\n",
    );
    write(join(driver, "main.blood"), harness("", target, name + ".port"));
    const built = compile(root, { entry: "replay.main" });
    ensure(
      built.compiler === report.compiler,
      "compiler changed since approval; run gate",
    );
    const run = (rows) => replay(built.path, rows, target.result);
    const actual = run(calls);
    ensure(
      isDeepStrictEqual(expected, actual),
      "library consumer differs from the approved answers",
    );
    stable(run, calls, actual, "library consumer");
    return calls.length;
  });
}

export function library(dir, destination, name = "converted") {
  ensure(
    !lstatSync(destination, { throwIfNoEntry: false }),
    "destination already exists",
  );
  const approval = approved(dir);
  const files = sourceFiles(name, approval.target);
  const matched = checkConsumer(name, files, approval);
  ensure(
    approved(dir).report.gate_id === approval.report.gate_id,
    "gate changed during library verification",
  );
  const contract = {
    ...wireContract(approval),
    entry: name + ".port",
    consumer_matches: matched,
    files: Object.fromEntries(
      Object.entries(files).map(([path, data]) => [path, digest(data)]),
    ),
  };
  installSource(destination, files);
  save(join(destination, "contract.json"), contract);
  return { status: "EXPORTED", directory: destination, ...contract };
}

export const libraryCommands = {
  library: [
    "DIR DEST",
    "Export Blood source after replay in an independent consumer",
    {
      name: {
        type: "string",
        description: "Blood package name (default converted)",
      },
    },
    ([dir, dest], flags) => library(dir, dest, flags.name),
  ],
};
