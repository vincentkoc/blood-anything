import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { validateHttp } from "./http.mjs";
import { ensure } from "../system.mjs";

export const text = (value) =>
  typeof value === "string" && value.isWellFormed();
export const argument = (value) => text(value) && !value.includes("\0");
const argv = (value) => Array.isArray(value) && value.every(argument);
export const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export function checkFields(value, keys) {
  ensure(
    object(value) && Object.keys(value).every((key) => keys.includes(key)),
    "invalid or unexpected app fields",
  );
}

export function validate(spec) {
  ensure(
    object(spec) &&
      Array.isArray(spec.cases) &&
      spec.cases.length > 0 &&
      spec.cases.length <= 1000,
    "expected 1 to 1000 application cases",
  );
  if (spec.kind === "http") return validateHttp(spec);
  ensure(spec.kind === "cli", "expected a CLI or HTTP application");
  checkFields(spec, ["kind", "command", "cases"]);
  ensure(
    argv(spec.command) && spec.command[0],
    "expected a nonempty command array",
  );
  for (const c of spec.cases) {
    checkFields(c, ["args", "stdin"]);
    ensure(
      (c.args === undefined || argv(c.args)) &&
        (c.stdin === undefined || text(c.stdin)),
      "CLI cases accept string args and text stdin",
    );
  }
}

export function observeCli(spec, cwd, cmd = spec.command) {
  validate(spec);
  return spec.cases.map(({ args = [], stdin = "" }) => {
    const [exe, ...prefix] = cmd;
    const child = spawnSync(exe, [...prefix, ...args], {
      cwd,
      input: Buffer.from(stdin),
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
    });
    if (child.error) throw child.error;
    ensure(
      child.signal === null && Number.isInteger(child.status),
      "command terminated by signal " + child.signal,
    );
    return {
      exit: child.status,
      stdout: child.stdout.toString("base64"),
      stderr: child.stderr.toString("base64"),
    };
  });
}

export function differences(expected, actual) {
  ensure(
    Array.isArray(expected) &&
      expected.length > 0 &&
      expected.length === actual.length,
    "application result count changed",
  );
  let first_mismatch = null,
    matched = 0;
  for (const [i, a] of expected.entries()) {
    const b = actual[i];
    if (isDeepStrictEqual(a, b)) {
      matched++;
      continue;
    }
    if (first_mismatch) continue;
    const field = [...new Set([...Object.keys(a), ...Object.keys(b)])].find(
      (key) => !isDeepStrictEqual(a[key], b[key]),
    );
    first_mismatch = { case: i + 1, field };
    if (["stdout", "stderr", "body"].includes(field)) {
      const left = Buffer.from(a[field], "base64"),
        right = Buffer.from(b[field], "base64");
      let offset = 0;
      while (
        offset < left.length &&
        offset < right.length &&
        left[offset] === right[offset]
      )
        offset++;
      Object.assign(first_mismatch, {
        offset,
        expected_bytes: left.length,
        actual_bytes: right.length,
      });
    } else if (field === "headers") {
      first_mismatch.names = [
        ...new Set([...Object.keys(a.headers), ...Object.keys(b.headers)]),
      ].filter((name) => !isDeepStrictEqual(a.headers[name], b.headers[name]));
    } else {
      Object.assign(first_mismatch, { expected: a[field], actual: b[field] });
    }
  }
  return {
    status: first_mismatch ? "FAIL" : "PASS",
    total: expected.length,
    matched,
    first_mismatch,
  };
}
