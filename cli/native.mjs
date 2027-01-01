import { testCount as verifiedCount } from "./toolchain/receipt.mjs";
import { compilerEnv } from "./toolchain/environment.mjs";
import { compilerRequirement, supportsCompiler } from "./toolchain/release.mjs";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ensure, digest, executableName, root, run } from "./system.mjs";
import { nativeValue, outcome } from "./outcomes.mjs";
import { results } from "./contract.mjs";

const taggedWrite = String.raw`match result {
            .Ok(value) => {
                std.sys.Stdio.write_out("{\"ok\":")?
                std.sys.Stdio.write_out(std.json.encode(value))?
            },
            .Err(reason) => {
                std.sys.Stdio.write_out("{\"err\":")?
                std.sys.Stdio.write_out(std.json.encode(reason))?
            },
        }
        std.sys.Stdio.write_out("}")?`;

export function harness(code, shape, entry = "port") {
  const content = readFileSync(
    join(root, "blood_anything/drivers/runner.blood.in"),
    "utf8",
  );
  const parts = {
    CODE: code,
    ENTRY: entry,
    RESULT: shape.result,
    WRITE:
      outcome(shape.result)?.kind === "result"
        ? taggedWrite
        : "std.sys.Stdio.write_out(std.json.encode(result))?",
    ARGS: shape.types.map((_, i) => "row.a" + i).join(", "),
    FIELDS: shape.types.map((t, i) => "    a" + i + ": " + t).join("\n"),
  };
  return content.replace(
    /@(CODE|ENTRY|RESULT|ARGS|FIELDS|WRITE)@/g,
    (_, key) => parts[key],
  );
}

export function checkCode(code) {
  const body = code.replace(
    /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"/g,
    " ",
  );
  ensure(!/\bTODO_PORT\b/.test(body), "implement port.blood before checking");
  ensure(
    !/\b(needs|provide|extern|namespace)\b|\bstd\s*\.\s*(sys|os|ffi|Unsafe)\b|@(export|c_fn)\b/.test(
      body,
    ),
    "pure ports cannot request effects, FFI or another namespace",
  );
  ensure(!/(?<!\.)\bdbg\s*\(/.test(body), "pure ports cannot call dbg()");
}

export function compilerVersion() {
  const version = run("blood", ["--version"], { timeout: 10000 })
    .toString()
    .trim();
  ensure(
    supportsCompiler(version),
    "expected " + compilerRequirement + ", found " + version,
  );
  return version;
}

export function compile(
  dir,
  { entry, tests = false, name = "runner", verify = false } = {},
) {
  const compiler = compilerVersion();
  if (verify) {
    const version = compiler.split(/\s+/)[1];
    ensure(
      ["0.0.26", "0.0.28", "0.0.30"].includes(version),
      "pkg/verify requires Blood 0.0.26, 0.0.28 or 0.0.30",
    );
    const pin = version === "0.0.26" ? "verify" : "verify-" + version;
    for (const file of ["package.blood", "package.lock"])
      copyFileSync(join(root, "cli/toolchain", pin, file), join(dir, file));
  }
  const { BLOOD_DB, ...env } = compilerEnv();
  const flags = verify ? ["--frozen"] : [];
  const execute = (...args) =>
    run("blood", [...args, ...flags], { cwd: dir, timeout: 120000, env });
  execute("check");
  execute("lint");
  const executable = executableName(name);
  execute("build", ...(entry ? [entry] : []), "-o", executable);
  const path = resolve(dir, executable);
  const binary = readFileSync(path);
  ensure(binary.length > 0, "empty native executable");
  let testCount = 0;
  if (tests) {
    const report = JSON.parse(
      run("blood", ["test", "--json", "--engine", "native", ...flags], {
        cwd: dir,
        timeout: 120000,
        env: { ...env, BLOOD_NO_VERDICT_CACHE: "1" },
      }),
    );
    testCount = verifiedCount(report);
    ensure(
      binary.equals(readFileSync(path)),
      "executable changed during native tests",
    );
  }
  return { compiler, path, binary, binary_sha256: digest(binary), testCount };
}

export function compilePort(dir, target, test) {
  checkCode(target.code);
  const verify =
    target.tests !== null &&
    /^\/\/ blood-anything: verify(?:\r?\n|$)/.test(target.tests);
  if (!verify) {
    writeFileSync(
      join(dir, "package.blood"),
      'Package {\n    name: "replay"\n    version: "0.1.0"\n    entry: "replay.main"\n}\n',
    );
  }
  writeFileSync(join(dir, "main.blood"), harness(target.code, target));
  if (target.tests !== null)
    writeFileSync(join(dir, "port_tests.blood"), target.tests);
  return compile(dir, { tests: test && target.tests !== null, verify });
}

export function decode(stdout, count, result) {
  const text = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(stdout);
  ensure(text.endsWith("\n"), "incomplete native output");
  const lines = text.slice(0, -1).split("\n");
  ensure(
    count > 0 && lines.length === count,
    "expected one native output line per call",
  );
  const values = lines.map((line) => nativeValue(line, result));
  results(values, count, result);
  return values;
}

export class PortTrap extends Error {
  constructor(detail, completed, args) {
    super(
      "native port trapped on input " + JSON.stringify(args) + ": " + detail,
    );
    this.completed = completed;
    this.detail = detail;
  }
}

export function replay(path, rows, result) {
  const data = rows.map((row) =>
    Object.fromEntries(row.map((v, i) => ["a" + i, v])),
  );
  let output;
  try {
    output = run(path, [], {
      input: JSON.stringify(data),
      timeout: 15000,
      quiet: true,
    });
  } catch (error) {
    const child = error.cause;
    const detail = child?.stderr
      ?.toString()
      .match(/^blood trap: [^\r\n]+/)?.[0];
    if (child?.status !== 101 || !detail) throw error;
    // The harness emits one complete line only after a call returns.
    const count = child.stdout.reduce((n, byte) => n + (byte === 10), 0);
    if (count >= rows.length || (child.stdout.length && !count)) throw error;
    const completed = count ? decode(child.stdout, count, result) : [];
    throw new PortTrap(detail, completed, rows[count]);
  }
  return decode(output, rows.length, result);
}
