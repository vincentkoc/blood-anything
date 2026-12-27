// Automatically convert a multi-file JS/TS CLI app into a compiled Blood workspace.
import { lstatSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { parseFile, select, field, kids, js } from "../syntax.mjs";
import { resolveLocal } from "../dependencies.mjs";
import { translate } from "../translate.mjs";
import { signature, typeName } from "../contract.mjs";
import { buildMain } from "./convert-entry.mjs";
import { convertNativeCli } from "./convert-native.mjs";
import { reject, stringValue } from "../scalars.mjs";
import { dependency } from "../library.mjs";
import { compile } from "../native.mjs";
import { observeCli, differences, validate } from "./cases.mjs";
import {
  digest,
  ensure,
  newDirectory,
  readJson,
  save,
  scratch,
  scratchAsync,
  write,
} from "../system.mjs";

function packageName(name) {
  ensure(
    /^[a-z][a-z0-9_]*$/.test(name) &&
      !["std", "replay", "bin", "runner"].includes(name),
    "use a lowercase package identifier without hyphens or reserved names",
  );
}

function collectImports(parsed, filePath) {
  const locals = new Map();
  const builtins = new Set();
  if (parsed.language === "python") {
    for (const node of kids(parsed.root)) {
      if (node.type === "import_statement") {
        for (const item of node.childrenForFieldName("name")) {
          if (!["sys", "os"].includes(item.text))
            reject(node, "unsupported Python import: " + node.text.trim());
          builtins.add(item.text);
        }
        continue;
      }
      if (node.type !== "import_from_statement") continue;
      const mod = field(node, "module_name")?.text;
      if (!mod) reject(node, "missing module name in import");
      const target = resolveLocal(filePath, { spec: mod, kind: "module" });
      if (!target && mod === "pathlib") {
        const names = node.childrenForFieldName("name");
        if (names.length !== 1 || names[0].text !== "Path")
          reject(node, "expected from pathlib import Path");
        builtins.add("Path");
        continue;
      }
      if (!target)
        reject(
          node,
          "cannot resolve local import " + mod + " for app conversion",
        );
      for (const item of node.childrenForFieldName("name")) {
        const orig =
          item.type === "aliased_import"
            ? field(item, "name")?.text
            : item.text;
        const local =
          item.type === "aliased_import"
            ? field(item, "alias")?.text
            : item.text;
        if (!orig || !local) reject(item, "unsupported Python import item");
        locals.set(local, { file: target, name: orig });
      }
    }
    return { locals, builtins };
  }
  for (const node of kids(parsed.root)) {
    if (node.type !== "import_statement") continue;
    if (node.children.some((c) => c.type === "type")) continue;
    const specNode = field(node, "source");
    if (!specNode) continue;
    const spec = stringValue(specNode, parsed.language);
    if (spec === "node:fs" || spec === "fs") {
      const clause = kids(node).find((n) => n.type === "import_clause");
      if (!clause) continue;
      for (const binding of kids(clause)) {
        if (binding.type === "named_imports") {
          for (const item of kids(binding)) {
            if (!["readFileSync", "writeFileSync"].includes(item.text))
              reject(item, "unsupported fs import: " + item.text);
            builtins.add(item.text);
          }
        } else if (binding.text === "fs" || binding.text === "* as fs") {
          builtins.add("fs");
        } else reject(binding, "expected fs import");
      }
      continue;
    }
    const target = resolveLocal(filePath, { spec, kind: "esm" });
    if (!target)
      reject(
        node,
        "cannot resolve local import " + spec + " for app conversion",
      );
    for (const item of node.descendantsOfType("import_specifier")) {
      if (item.children.some((c) => c.type === "type")) continue;
      const orig = field(item, "name")?.text;
      const local = (field(item, "alias") ?? field(item, "name"))?.text;
      if (!orig || !local) reject(item, "unsupported import specifier");
      locals.set(local, { file: target, name: orig });
    }
  }
  return { locals, builtins };
}

class AppCompiler {
  constructor(entryPath, appName) {
    this.entryPath = realpathSync(entryPath);
    this.rootDir = dirname(this.entryPath);
    this.appName = appName;
    this.packages = new Map(); // pkgName -> { code, deps: Set, result, types, source, exportName }
    this.keyToPkg = new Map(); // "file::export::t1,t2" -> pkgName
    this.nextPkgId = 0;
    this.inProgress = new Set();
    this.parsedCache = new Map();
    this.importsCache = new Map();
  }

  async withGraph(entryPath, run) {
    const queue = [realpathSync(entryPath)];
    const visited = new Set();
    const openNext = async () => {
      while (queue.length) {
        const next = queue.shift();
        if (visited.has(next)) continue;
        visited.add(next);
        ensure(
          lstatSync(next).isFile(),
          "expected a regular source file: " + next,
        );
        return parseFile(next, async (parsed) => {
          ensure(
            js(parsed.language) || parsed.language === "python",
            "app convert supports JavaScript, TypeScript, and Python entry graphs: " +
              relative(this.rootDir, next),
          );
          const refs = collectImports(parsed, next);
          this.parsedCache.set(next, parsed);
          this.importsCache.set(next, refs);
          for (const ref of refs.locals.values()) {
            if (!visited.has(ref.file)) queue.push(ref.file);
          }
          return openNext();
        });
      }
      return run();
    };
    return openNext();
  }

  compileUnit(filePath, exportName, argTypes) {
    const key = [filePath, exportName, ...argTypes].join("::");
    if (this.keyToPkg.has(key)) {
      const pkg = this.keyToPkg.get(key);
      return { pkg, type: this.packages.get(pkg).result };
    }
    ensure(
      !this.inProgress.has(key),
      "recursive cross-file call is unsupported: " + exportName,
    );
    const parsed = this.parsedCache.get(filePath);
    const imports = this.importsCache.get(filePath).locals;
    const fn = select(parsed, exportName);
    const declared = signature(fn);
    if (declared) {
      ensure(
        declared.types.join(",") === argTypes.join(","),
        `argument types for ${exportName} (${argTypes.join(", ")}) differ from declaration (${declared.types.join(", ")})`,
      );
    }
    const declaredResult =
      declared?.result ?? (fn.result ? typeName(fn.result) : null);
    const pkg = "mod_" + this.nextPkgId++;
    ensure(
      pkg !== this.appName,
      "generated package name collided with app name",
    );
    const deps = new Set();
    this.inProgress.add(key);
    try {
      const emitted = translate(
        parsed,
        fn,
        { types: argTypes, result: declaredResult },
        {
          symbolName: "port",
          details: true,
          resolveExternal: (target, types) => {
            const ref = imports.get(target);
            if (!ref) return null;
            const resolved = this.compileUnit(ref.file, ref.name, types);
            deps.add(resolved.pkg);
            return { call: resolved.pkg + ".port", type: resolved.type };
          },
        },
      );
      this.keyToPkg.set(key, pkg);
      this.packages.set(pkg, {
        name: pkg,
        code: emitted.code,
        deps,
        result: emitted.type,
        types: argTypes,
        source: relative(this.rootDir, filePath),
        exportName,
      });
      return { pkg, type: emitted.type };
    } finally {
      this.inProgress.delete(key);
    }
  }

  buildMain() {
    return buildMain(
      this.parsedCache.get(this.entryPath),
      this.importsCache.get(this.entryPath),
      this.appName,
      (file, name, types) => this.compileUnit(file, name, types),
    );
  }
}

function outputFiles(root, files) {
  for (const [path, data] of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true, mode: 0o700 });
    write(join(root, path), data);
  }
}

export async function convertApp(entry, dest, { name = "app", cases } = {}) {
  if (/\.(?:go|rs|c)$/i.test(entry)) {
    return convertNativeCli(entry, dest, { name, cases });
  }
  packageName(name);
  ensure(
    !lstatSync(dest, { throwIfNoEntry: false }),
    "destination already exists",
  );
  const compiler = new AppCompiler(entry, name);
  const { mainCode, entryDeps } = await compiler.withGraph(entry, () =>
    compiler.buildMain(),
  );
  const files = new Map();
  const pkgNames = [...compiler.packages.keys()];
  files.set(
    "workspace.blood",
    "Workspace { members: " + JSON.stringify([...pkgNames, name]) + " }\n",
  );
  for (const pkg of compiler.packages.values()) {
    files.set(
      join(pkg.name, "lib.blood"),
      `namespace ${pkg.name}\n\n${pkg.code}`,
    );
    files.set(
      join(pkg.name, "package.blood"),
      `Package {\n    name: "${pkg.name}"\n    version: "0.1.0"\n    caps: []\n    deps: [${[...pkg.deps].map(dependency).join(", ")}]\n}\n`,
    );
  }
  files.set(join(name, "main.blood"), mainCode);
  files.set(
    join(name, "package.blood"),
    `Package {\n    name: "${name}"\n    entry: "${name}.main"\n    deps: [${[...entryDeps].map(dependency).join(", ")}]\n}\n`,
  );
  const built = scratch((temp) => {
    outputFiles(temp, files);
    return compile(temp, { entry: name + ".main" });
  });
  let verification = null;
  if (cases) {
    const manifestPath = realpathSync(cases);
    const spec = readJson(manifestPath);
    validate(spec);
    ensure(spec.kind === "cli", "--cases expects a CLI app manifest");
    const cwd = dirname(manifestPath);
    const expected = await observeCli(spec, cwd);
    const actual = await scratchAsync(async (temp) => {
      const bin = join(temp, "app");
      write(bin, built.binary, 0o700);
      return observeCli({ ...spec, command: [bin] }, cwd);
    });
    verification = differences(expected, actual);
    if (verification.status !== "PASS") {
      return {
        ...verification,
        mode: "app-convert",
      };
    }
  }
  const contract = {
    schema: 1,
    entry: name + ".main",
    modules: [...compiler.packages.values()].map((p) => ({
      package: p.name,
      source: p.source,
      export: p.exportName,
      inputs: p.types,
      result: p.result,
      deps: [...p.deps],
    })),
    compiler: built.compiler,
    binary_sha256: built.binary_sha256,
    platform: process.platform,
    arch: process.arch,
    files: Object.fromEntries(
      [...files].map(([key, data]) => [key, digest(data)]),
    ),
    ...(verification ? { verification } : {}),
  };
  newDirectory(dest);
  outputFiles(dest, files);
  mkdirSync(join(dest, "bin"), { mode: 0o700 });
  write(join(dest, "bin", name), built.binary, 0o700);
  save(join(dest, "contract.json"), contract);
  return {
    status: verification ? verification.status : "BUILT",
    mode: "app-convert",
    directory: dest,
    binary: join(dest, "bin", name),
    ...(verification
      ? { matched: verification.matched, total: verification.total }
      : {}),
    ...contract,
  };
}
