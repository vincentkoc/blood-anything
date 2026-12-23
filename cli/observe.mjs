import { rustObserve } from "./rust/driver.mjs";
import { randomBytes } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { root, run, ensure, scratch, readJson, digest } from "./system.mjs";
import { inputs, results } from "./contract.mjs";
import { js, languageFor } from "./syntax.mjs";

const driver = (file) => join(root, "blood_anything", "drivers", file);
const programs = {
  python: ["python3", ["-I", "-B", driver("observe.py")]],
  ruby: ["ruby", ["-EUTF-8", driver("observe.rb")]],
  javascript: [process.execPath, [driver("node.mjs")]],
  typescript: [
    process.execPath,
    ["--disable-warning=ExperimentalWarning", driver("node.mjs")],
  ],
};

export function runtimeVersion(lang) {
  if (js(lang)) return "node " + process.version;
  const cmd =
    lang === "rust" ? "rustc" : lang === "go" ? "go" : programs[lang]?.[0];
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

export function observe(source, name, rows, shape, range) {
  inputs(rows, shape, range);
  const path = realpathSync(source);
  const lang = languageFor(path);
  if (lang === "rust") {
    const values = rustObserve(path, name, rows, shape);
    results(values, rows.length, shape.result);
    return values;
  }
  const token = randomBytes(16).toString("hex");
  const exec = (exe, args, payload) =>
    run(exe, args, {
      cwd: dirname(path),
      input: JSON.stringify(payload),
      timeout: 15000,
      quiet: true,
    });
  let raw;
  if (lang === "go") {
    raw = scratch((dir) =>
      exec(goBinary(path, name, dir), [], { token, rows }),
    );
  } else {
    ensure(programs[lang], "unsupported language");
    raw = exec(...programs[lang], [path, name, rows, token]);
  }
  const text = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(raw);
  ensure(
    text.startsWith(token + "[") && text.endsWith("]" + token),
    "missing or unexpected observation output; the original must not write to stdout",
  );
  const values = JSON.parse(text.slice(token.length, -token.length));
  results(values, rows.length, shape?.result);
  return values;
}

export function workload(script, source = "", name = "") {
  const file = resolve(script);
  ensure(
    !source || languageFor(source) === "python",
    "--from-tests requires a Python source",
  );
  const hash = digest(readFileSync(file));
  return scratch((dir) => {
    const out = join(dir, "captured.json");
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
