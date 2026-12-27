// Execute a Bash function per case using positional arguments and strict result parsing.
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { ensure } from "../system.mjs";
import { int32 } from "../contract.mjs";

function encodeArg(value, type) {
  if (type === "bool") return value ? "true" : "false";
  return String(value);
}

function decodeResult(stdout, status, resultType) {
  if (resultType === "bool") {
    const trimmed = stdout.trim();
    if (trimmed === "true") return true;
    if (trimmed === "false") return false;
    if (trimmed === "") {
      if (status === 0) return true;
      if (status === 1) return false;
    }
    throw new Error("expected true/false output or exit status 0/1 from Bash");
  }
  ensure(status === 0, "Bash function exited with nonzero status " + status);
  if (resultType === "i64") {
    const trimmed = stdout.trim();
    ensure(
      /^-?(?:0|[1-9][0-9]*)$/.test(trimmed),
      "expected decimal integer output from Bash, got " +
        JSON.stringify(trimmed),
    );
    const n = Number(trimmed);
    ensure(int32(n), "Bash integer result outside signed 32-bit wire range");
    return n;
  }
  if (resultType === "f64") {
    const trimmed = stdout.trim();
    const n = Number(trimmed);
    ensure(
      trimmed !== "" && Number.isFinite(n) && !Object.is(n, -0),
      "expected finite number output from Bash",
    );
    return n;
  }
  // Exact UTF-8 string output (strip nothing; functions use printf '%s' for exact strings).
  return stdout;
}

export function bashDriver(source, name, shape) {
  ensure(
    /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name),
    "expected a safe Bash function identifier",
  );
  ensure(
    shape?.types && shape?.result,
    "Bash observation requires --types or a declared signature",
  );
  ensure(
    !shape.types.some((t) => t.startsWith("Vec<")) &&
      !shape.result.startsWith("Vec<") &&
      !/^(Option|Result)</.test(shape.result),
    "Bash driver supports scalar i64, f64, bool, and str contracts",
  );
  const cwd = dirname(source);
  const script = 'set -euo pipefail\nsource "$1"\nshift\n"$1" "${@:2}"\n';
  return (rows) =>
    rows.map((row) => {
      const args = row.map((v, i) => encodeArg(v, shape.types[i]));
      const child = spawnSync(
        "bash",
        ["-c", script, "blood-bash", source, name, ...args],
        {
          cwd,
          encoding: "utf8",
          timeout: 15000,
          maxBuffer: 16 * 1024 * 1024,
        },
      );
      if (child.error) throw child.error;
      ensure(
        !child.stderr.length,
        "unexpected Bash stderr: " + child.stderr.slice(0, 240),
      );
      return decodeResult(child.stdout, child.status, shape.result);
    });
}
