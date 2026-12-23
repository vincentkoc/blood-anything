// Standard-library-only Node client for a Blood Anything export.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const runner = fileURLToPath(new URL("./runner", import.meta.url));
const contract = JSON.parse(readFileSync(new URL("./contract.json", import.meta.url), "utf8"));
const fullRange = [-2147483648, 2147483647];

function validate(value, kind, range, input) {
  if (kind === "bool" && typeof value === "boolean") return;
  if (kind === "str" && typeof value === "string" && value.isWellFormed() &&
      (!input || !value.includes("\0"))) return;
  if (kind === "i64" && Number.isInteger(value) && !Object.is(value, -0) &&
      value >= range[0] && value <= range[1]) return;
  throw new TypeError("value outside the recorded " + kind + " contract");
}

export function batch(rows) {
  if (contract.schema !== 1 || !Array.isArray(rows) || !rows.length) {
    throw new TypeError("expected a nonempty batch and a v1 contract");
  }
  const data = Array.from(rows, (row) => {
    if (!Array.isArray(row) || row.length !== contract.inputs.length) {
      throw new TypeError("wrong arity");
    }
    const fields = {};
    contract.inputs.forEach((kind, i) => {
      const value = row[i];
      validate(value, kind, contract.int_range ?? fullRange, true);
      fields["a" + i] = value;
    });
    return fields;
  });
  if (createHash("sha256").update(readFileSync(runner)).digest("hex") !== contract.binary_sha256) {
    throw new Error("native runner changed");
  }
  const child = spawnSync(runner, [], {
    input: JSON.stringify(data),
    timeout: 15000,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error("Blood runner failed");
  const output = new TextDecoder("utf-8", { fatal: true }).decode(child.stdout);
  const lines = output.replace(/\n$/, "").split("\n");
  if (lines.length !== rows.length) throw new Error("wrong result count");
  return lines.map((line) => {
    const value = JSON.parse(line);
    validate(value, contract.result, fullRange, false);
    return value;
  });
}

export function port(...args) {
  return batch([args])[0];
}
