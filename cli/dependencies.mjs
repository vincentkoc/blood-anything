import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { digest, ensure } from "./system.mjs";
import { field, kids, parseFile, js, languageFor, line } from "./syntax.mjs";
import { stringValue } from "./scalars.mjs";

function* pythonPaths(node) {
  const names = node
    .childrenForFieldName("name")
    .map((n) => (field(n, "name") ?? n).text);
  if (node.type === "import_statement") {
    yield* names;
    return;
  }
  const mod = field(node, "module_name")?.text;
  if (!mod) return;
  yield mod;
  for (const name of names) yield mod + (mod.endsWith(".") ? "" : ".") + name;
}

export function imports(parsed) {
  const { root, language } = parsed;
  const refs = [];
  function add(node, spec, kind = "module") {
    refs.push({ spec, kind, line: line(node) });
  }
  if (js(language)) {
    for (const node of kids(root)) {
      const ref = field(node, "source");
      if (!ref || !["import_statement", "export_statement"].includes(node.type))
        continue;
      if (node.children.some((c) => c.type === "type")) continue;
      add(node, stringValue(ref, language), "esm");
    }
    for (const call of root.descendantsOfType("call_expression")) {
      if (!["import", "require"].includes(field(call, "function")?.text))
        continue;
      const arg = field(call, "arguments")?.namedChildren[0];
      if (arg?.type === "string") add(call, stringValue(arg, language));
      else add(call, null, "dynamic");
    }
  }
  if (language === "python") {
    for (const node of root.descendantsOfType([
      "import_statement",
      "import_from_statement",
    ])) {
      for (const name of pythonPaths(node)) add(node, name);
    }
  }
  if (language === "ruby") {
    for (const call of root.descendantsOfType("call")) {
      const fn = field(call, "method")?.text;
      if (fn !== "require_relative" && fn !== "require") continue;
      const param = field(call, "arguments")?.namedChildren[0];
      if (param?.type === "string") add(call, stringValue(param, language), fn);
      else add(call, null, "dynamic");
    }
  }
  return refs;
}

function packageRoots(path) {
  const dirs = [];
  let dir = dirname(path);
  while (existsSync(join(dir, "__init__.py"))) {
    dirs.push(dir);
    if (dir === dirname(dir)) break;
    dir = dirname(dir);
  }
  return { dirs, base: dir };
}

function localURL(spec) {
  return typeof spec === "string" && /^(?:\.{1,2}\/|\/|file:)/.test(spec);
}

export function resolveLocal(path, ref) {
  if (!ref.spec) return null;
  const lang = languageFor(path);
  const base = dirname(path);
  let paths = [];
  if (js(lang) && localURL(ref.spec)) {
    const target = fileURLToPath(new URL(ref.spec, pathToFileURL(path)));
    paths = [
      target,
      ...[".js", ".mjs", ".cjs", ".ts", ".mts", ".cts"].flatMap((ext) => [
        target + ext,
        join(target, "index" + ext),
      ]),
    ];
  } else if (lang === "ruby" && ref.kind === "require_relative") {
    const target = resolve(base, ref.spec);
    paths = [target, target + ".rb"];
  } else if (lang === "python") {
    const dots = ref.spec.match(/^\.+/)?.[0]?.length ?? 0;
    const suffix = ref.spec.slice(dots).split(".").join(sep);
    const roots = dots
      ? [resolve(base, ...Array(dots - 1).fill(".."))]
      : [packageRoots(path).base, base];
    for (const dir of roots) {
      const stem = join(dir, suffix);
      if (suffix) paths.push(stem + ".py");
      paths.push(join(stem, "__init__.py"));
    }
  }
  for (const candidate of paths) {
    const stat = lstatSync(candidate, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink())
      throw new Error("local dependency uses a symlink: " + ref.spec);
    if (stat?.isFile()) return realpathSync(candidate);
  }
  return null;
}

export async function sourceSnapshot(source) {
  const start = realpathSync(source);
  const base = dirname(start);
  const pending = new Set([start]);
  const files = new Map();
  const warnings = new Set();
  let bytes = 0;
  for (const path of pending) {
    ensure(
      pending.size <= 256,
      "more than 256 local dependencies; choose a smaller boundary",
    );
    const stat = lstatSync(path);
    bytes += stat.size;
    ensure(
      stat.isFile() && bytes <= 16777216,
      "source and dependencies exceed 16 MiB",
    );
    if (!languageFor(path)) {
      files.set(relative(base, path), digest(readFileSync(path)));
      continue;
    }
    const { hash, refs } = await parseFile(path, (p) => ({
      hash: digest(p.bytes),
      refs: imports(p),
    }));
    files.set(relative(base, path), hash);
    if (languageFor(path) === "python") {
      for (const dir of packageRoots(path).dirs)
        pending.add(join(dir, "__init__.py"));
    }
    for (const ref of refs) {
      const resolved = resolveLocal(path, ref);
      if (resolved) {
        if (ref.kind === "esm") {
          const target = fileURLToPath(new URL(ref.spec, pathToFileURL(path)));
          ensure(
            lstatSync(target, { throwIfNoEntry: false })?.isFile(),
            relative(base, path) +
              ":" +
              ref.line +
              ": Node ESM requires the full file name for " +
              JSON.stringify(ref.spec),
          );
        }
        pending.add(resolved);
      } else if (ref.kind === "dynamic")
        warnings.add("dynamic imports are not fingerprinted");
      else if (localURL(ref.spec) && js(languageFor(path)))
        throw new Error("unresolved local dependency at line " + ref.line);
      else if (!ref.spec?.startsWith("node:"))
        warnings.add(
          "external or unresolved modules are outside the local file snapshot",
        );
    }
  }
  return {
    files: Object.fromEntries(
      [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
    warnings: [...warnings].sort(),
  };
}

export function verifyFiles(source, snapshot) {
  ensure(
    snapshot?.files && Object.keys(snapshot.files).length > 0,
    "missing source dependency snapshot",
  );
  for (const [name, hash] of Object.entries(snapshot.files)) {
    const path = resolve(dirname(source), name);
    ensure(
      lstatSync(path, { throwIfNoEntry: false })?.isFile() &&
        digest(readFileSync(path)) === hash,
      "source or imported helper changed; create a fresh recording",
    );
  }
}
