import {
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  mkdirSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { compile } from "../native.mjs";
import { digest, ensure, readJson, write } from "../system.mjs";

export function packageInputs(input) {
  ensure(
    lstatSync(input).isDirectory(),
    "expected a regular package directory",
  );
  const source = realpathSync(input);
  const files = new Map();
  let entry;
  const manifest = join(source, "workspace.blood");
  if (lstatSync(manifest, { throwIfNoEntry: false })) {
    const contract = readJson(join(source, "contract.json"));
    ensure(
      contract.schema === 1 &&
        /^[a-z][a-z0-9_]*\.main$/.test(contract.entry) &&
        contract.files?.["workspace.blood"],
      "expected a workspace created by compose",
    );
    entry = contract.entry;
    for (const [name, hash] of Object.entries(contract.files)) {
      ensure(
        name === "workspace.blood" ||
          /^[a-z][a-z0-9_]*\/(?:package|main|lib)\.blood$/.test(name),
        "invalid workspace source path",
      );
      const path = join(source, name);
      ensure(
        lstatSync(dirname(path)).isDirectory() && lstatSync(path).isFile(),
        "expected regular workspace sources",
      );
      const data = readFileSync(path);
      ensure(
        digest(data) === hash,
        "composed source changed; rebuild the workspace",
      );
      files.set(name, data);
    }
  } else {
    for (const name of readdirSync(source).sort()) {
      if (
        name === ".blood" ||
        !(name.endsWith(".blood") || name === "package.lock")
      )
        continue;
      const path = join(source, name);
      ensure(lstatSync(path).isFile(), "expected regular Blood sources");
      files.set(name, readFileSync(path));
    }
    ensure(
      files.has("package.blood"),
      "expected a self-contained Blood package",
    );
  }
  const sources = Object.fromEntries(
    [...files].map(([name, data]) => [name, digest(data)]),
  );
  return { files, sources, entry };
}

export function buildApp(temp, path) {
  const { files, entry, sources } = packageInputs(path);
  for (const [name, data] of files) {
    const target = join(temp, name);
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    write(target, data);
  }
  return { ...compile(temp, { entry }), sources, entry };
}
