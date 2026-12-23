import { compilePort, replay } from "./native.mjs";
import { compilerEnv } from "./toolchain/environment.mjs";
import { run, version, scratch, ensure } from "./system.mjs";

const tools = {
  blood: [
    "--version",
    "Install Blood 0.0.19 with blood-anything toolchain install NEW_DIR. Keep its std-store beside the executable.",
  ],
  clang: ["--version", "Install Clang 16 or later for the build host."],
  python3: ["--version", "Python sources need Python 3.11 or later."],
  ruby: ["--version", "Ruby sources need Ruby 2.6 or later."],
  rustc: [
    "--version",
    "Standalone Rust sources need rustc 1.63 or later on PATH. If rustup is installed, check rustup toolchain list and select a working toolchain.",
  ],
  go: ["version", "Go sources need Go 1.19 or later."],
};

function check(name, flag, remedy) {
  try {
    const banner = run(name, [flag], { timeout: 10000 })
      .toString()
      .split("\n")[0];
    const match = banner.match(/\b(?:go)?(\d+)\.(\d+)(?:\.(\d+))?/);
    const [major, minor] = match ? match.slice(1, 3).map(Number) : [0, 0];
    const valid = {
      blood: /^blood 0\.0\.19(?:\s|$)/.test(banner),
      clang: major >= 16,
      python3: major > 3 || (major === 3 && minor >= 11),
      ruby: major > 2 || (major === 2 && minor >= 6),
      rustc: major > 1 || (major === 1 && minor >= 63),
      go: major > 1 || (major === 1 && minor >= 19),
    }[name];
    return { version: banner, ok: valid, ...(valid ? {} : { remedy }) };
  } catch {
    return { ok: false, remedy };
  }
}

function nativeProbe() {
  try {
    return scratch((tmp) => {
      const target = {
        types: ["i64"],
        result: "i64",
        code: "pub fn port(x: i64) -> i64 { x + 1 }",
        tests:
          'namespace replay\n\ntest "successor" { assert port(41) == 42 }\n',
      };
      const build = compilePort(tmp, target, true);
      const values = replay(build.path, [[41], [-1]], "i64");
      ensure(
        build.testCount === 1 && values[0] === 42 && values[1] === 0,
        "unexpected native probe result",
      );
      return {
        ok: true,
        tests: build.testCount,
        matched: values.length,
        version: "build, 1 test and 2 calls passed",
      };
    });
  } catch (error) {
    return {
      ok: false,
      error: error.message,
      remedy:
        "Check the matching std-store, Clang and linker. Run doctor --build --json for details.",
    };
  }
}
const runtimes = {
  javascript: "node",
  typescript: "node",
  python: "python3",
  ruby: "ruby",
  go: "go",
  rust: "rustc",
};
export function doctor(_, flags = {}) {
  if (flags.language !== undefined)
    ensure(
      Object.hasOwn(runtimes, flags.language),
      "choose a language: " + Object.keys(runtimes).join(", "),
    );
  const checks = Object.fromEntries(
    Object.entries(tools).map(([name, spec]) => [name, check(name, ...spec)]),
  );
  checks.node = { ok: true, version: process.version };
  const required = ["blood", "clang"];
  if (flags.language) required.push(runtimes[flags.language]);
  if (flags.build) {
    required.push("native");
    checks.native =
      checks.blood.ok && checks.clang.ok
        ? nativeProbe()
        : {
            ok: false,
            remedy:
              "Resolve the missing compiler or Clang before probing native execution.",
          };
  }
  const cpu = compilerEnv().BLOOD_CPU;
  const missing = required.filter((name) => !checks[name].ok);
  return {
    status: missing.length ? "MISSING" : "OK",
    schema: 1,
    version,
    platform: process.platform,
    arch: process.arch,
    checks,
    required,
    missing,
    runtimes,
    cpu: cpu === "generic" ? "generic" : cpu ? "custom" : "default",
  };
}
