import { checkWorkload } from "./workload/runtime.mjs";
import { nodeWorkload } from "./workload/node.mjs";
import { rustDriver } from "./rust/driver.mjs";
import { cDriver } from "./c/driver.mjs";
import { bashDriver } from "./bash/driver.mjs";
import { randomBytes } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { root, run, ensure, scratch, readJson, digest } from "./system.mjs";
import { inputs, results, mapElement } from "./contract.mjs";
import { js, languageFor } from "./syntax.mjs";

const driver = (file) => join(root, "blood_anything", "drivers", file);
const nodeDriver = [
  "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
  driver("node.mjs"),
];
const programs = {
  python: ["python3", ["-I", "-B", driver("observe.py")]],
  ruby: ["ruby", ["-EUTF-8", driver("observe.rb")]],
  javascript: [process.execPath, nodeDriver],
  typescript: [
    process.execPath,
    ["--disable-warning=ExperimentalWarning", ...nodeDriver],
  ],
};

export function runtimeVersion(lang) {
  if (js(lang)) return "node " + process.version;
  const cmd =
    lang === "rust"
      ? "rustc"
      : lang === "go"
        ? "go"
        : lang === "c"
          ? "clang"
          : lang === "bash"
            ? "bash"
            : programs[lang]?.[0];
  ensure(cmd, "unsupported language");
  return run(cmd, [lang === "go" ? "version" : "--version"], { timeout: 10000 })
    .toString()
    .split("\n")[0]
    .trim();
}

function goBinary(source, name, dir) {
  ensure(
    /^[a-zA-Z_]\w*$/.test(name) && !["main", "init"].includes(name),
    "expected an ordinary Go function",
  );
  const text = readFileSync(source, "utf8");
  ensure(/^\s*package\s+\w+/m.test(text), "expected a Go package");
  writeFileSync(
    join(dir, "source.go"),
    text.replace(/^([ \t]*package[ \t]+)\w+/m, "$1main"),
  );
  writeFileSync(
    join(dir, "driver.go"),
    readFileSync(driver("observe.go.txt"), "utf8").replace("FUNCTION", name),
  );
  run("go", ["build", "-o", "observe", "driver.go", "source.go"], {
    cwd: dir,
    timeout: 120000,
  });
  return join(dir, "observe");
}

// Run map results in a child so validation sees the original properties and
// numbers before JSON.stringify can discard keys or turn negative zero into zero.
if (import.meta.main) {
  const [source, name, rows, token, result] = JSON.parse(
    readFileSync(0, "utf8"),
  );
  const fn = (await import(pathToFileURL(source).href))[name];
  ensure(typeof fn === "function", "expected a named function export");
  const signature = Function.prototype.toString.call(fn).split(/=>|\)/, 1)[0];
  ensure(
    !/\.\.\.|=/.test(signature) &&
      rows.every((args) => args.length === fn.length),
    "wrong arity or unsupported signature",
  );
  const values = rows.map((args) => fn(...args));
  results(values, rows.length, result);
  process.stdout.write(token + JSON.stringify(values) + token);
}

function jsonBatch(path, name, lang, rows, goPath, resultType = null) {
  const token = randomBytes(16).toString("hex");
  const [exe, args] = goPath ? [goPath, []] : programs[lang];
  const payload = goPath
    ? { token, rows }
    : js(lang)
      ? [path, name, rows, token, resultType]
      : [path, name, rows, token];
  const mapResult =
    js(lang) &&
    (mapElement(resultType) ||
      (resultType === null &&
        rows[0].some(
          (v) => v !== null && typeof v === "object" && !Array.isArray(v),
        )));
  const raw = run(exe, mapResult ? args.with(-1, import.meta.filename) : args, {
    cwd: dirname(path),
    input: JSON.stringify(payload),
    timeout: 15000,
    quiet: true,
  });
  const text = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(raw);
  ensure(
    text.startsWith(token + "[") && text.endsWith("]" + token),
    "missing or unexpected observation output; the original must not write to stdout",
  );
  return JSON.parse(text.slice(token.length, -token.length));
}

// Build compiled drivers once per comparison. Every batch gets a new child process.
export function withObserver(source, name, shape, range, consume) {
  const path = realpathSync(source);
  const lang = languageFor(path);
  const use = (driver) =>
    consume((rows) => {
      inputs(rows, shape, range);
      const values = driver(rows);
      results(values, rows.length, shape?.result);
      return values;
    });
  if (lang === "rust")
    return scratch((dir) => use(rustDriver(path, name, shape, dir)));
  if (lang === "c")
    return scratch((dir) => use(cDriver(path, name, shape, dir)));
  if (lang === "bash") return use(bashDriver(path, name, shape));
  if (lang === "go")
    return scratch((dir) => {
      const exe = goBinary(path, name, dir);
      return use((rows) => jsonBatch(path, name, lang, rows, exe));
    });
  ensure(programs[lang], "unsupported language");
  return use((rows) =>
    jsonBatch(path, name, lang, rows, undefined, shape?.result),
  );
}

export function observe(source, name, rows, shape, range) {
  inputs(rows, shape, range);
  return withObserver(source, name, shape, range, (runBatch) => runBatch(rows));
}

export function workload(script, source = "", name = "") {
  const file = resolve(script);
  if (source) checkWorkload(file, source);
  const hash = digest(readFileSync(file));
  return scratch((dir) => {
    const out = join(dir, "captured.json");
    if (source && js(languageFor(source)))
      nodeWorkload(file, out, realpathSync(source), name);
    else
      run(
        "python3",
        [
          "-I",
          "-B",
          driver("workload.py"),
          file,
          out,
          source ? realpathSync(source) : "",
          name,
        ],
        { timeout: 120000 },
      );
    ensure(
      hash === digest(readFileSync(file)),
      "workload changed during capture",
    );
    const [first, second] = readJson(out);
    if (!source) return { elapsed: first, entries: second };
    inputs(first);
    results(second, first.length);
    return {
      rows: first,
      expected: second,
      workload_sha256: hash,
      workload_file: realpathSync(file),
    };
  });
}
