import { run, version } from "./system.mjs";

const tools = {
  blood: [
    "--version",
    "Install Blood 0.0.19 and keep its std-store beside the executable.",
  ],
  clang: ["--version", "Install Clang 16 or later for the build host."],
  python3: ["--version", "Python sources need Python 3.11 or later."],
  ruby: ["--version", "Ruby sources need Ruby 2.6 or later."],
  rustc: [
    "--version",
    "Standalone Rust sources need rustc 1.63 or later on PATH.",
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

export function doctor() {
  const checks = Object.fromEntries(
    Object.entries(tools).map(([name, spec]) => [name, check(name, ...spec)]),
  );
  checks.node = { ok: true, version: process.version };
  const required = ["blood", "clang"];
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
    runtimes: {
      javascript: "node",
      typescript: "node",
      python: "python3",
      ruby: "ruby",
      go: "go",
      rust: "rustc",
    },
  };
}
