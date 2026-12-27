// Standard-library-only Node client for a Blood Anything export.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isProxy } from "node:util/types";

const runner = fileURLToPath(new URL("./runner", import.meta.url));
const contract = JSON.parse(
  readFileSync(new URL("./contract.json", import.meta.url), "utf8"),
);
const fullRange = [-2147483648, 2147483647];
let verifiedFingerprint = null;
// Scalar bundles remain self-contained. Outcome bundles ship the same decoder as the gate.
const outputs = contract.schema === 2 ? await import("./outcomes.mjs") : null;
if (outputs && !outputs.outcome(contract.result))
  throw new TypeError("unknown output contract");

function verifyRunner() {
  const info = statSync(runner);
  const fingerprint = `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
  if (fingerprint === verifiedFingerprint) return;
  if (
    createHash("sha256").update(readFileSync(runner)).digest("hex") !==
    contract.binary_sha256
  ) {
    verifiedFingerprint = null;
    throw new Error("native runner changed");
  }
  verifiedFingerprint = fingerprint;
}

function validate(value, kind, range, input) {
  if (kind === "bool" && typeof value === "boolean") return;
  if (
    kind === "str" &&
    typeof value === "string" &&
    value.isWellFormed() &&
    (!input || !value.includes("\0"))
  )
    return;
  if (
    kind === "i64" &&
    Number.isInteger(value) &&
    !Object.is(value, -0) &&
    value >= range[0] &&
    value <= range[1]
  )
    return;
  if (
    kind === "f64" &&
    typeof value === "number" &&
    Number.isFinite(value) &&
    !Object.is(value, -0)
  )
    return;
  const vec = /^Vec<(i64|bool|str)>$/.exec(kind);
  if (vec && Array.isArray(value)) {
    const elem = vec[1];
    for (const item of value) validate(item, elem, range, input);
    return;
  }
  const map = /^Map<str, (i64|str|bool|f64)>$/.exec(kind);
  if (
    map &&
    value &&
    typeof value === "object" &&
    !isProxy(value) &&
    !Array.isArray(value)
  ) {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      for (const key of Reflect.ownKeys(value)) {
        const field = Object.getOwnPropertyDescriptor(value, key);
        if (key === "__proto__" || !field.enumerable)
          throw new TypeError("invalid key in " + kind);
        validate(key, "str", fullRange, true);
        validate(field.value, map[1], range, input);
      }
      return;
    }
  }
  throw new TypeError("value outside the recorded " + kind + " contract");
}

export function batch(rows) {
  checkPlatform();
  if (!Array.isArray(rows) || !rows.length) {
    throw new TypeError("expected a nonempty batch and a supported contract");
  }
  const data = Array.from(rows, encodeRow);
  verifyRunner();
  const child = spawnSync(runner, [], {
    input: JSON.stringify(data),
    timeout: 15000,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (child.error) throw child.error;
  if (child.stderr.length) throw new Error("unexpected native stderr");
  if (child.status !== 0) throw new Error("Blood runner failed");
  const output = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(child.stdout);
  if (!output.endsWith("\n")) throw new Error("incomplete native output");
  const lines = output.slice(0, -1).split("\n");
  if (lines.length !== rows.length) throw new Error("wrong result count");
  return lines.map(decodeLine);
}

function checkPlatform() {
  if (
    (contract.platform && contract.platform !== process.platform) ||
    (contract.arch && contract.arch !== process.arch)
  ) {
    throw new Error("native bundle targets another platform");
  }
  if (![1, 2].includes(contract.schema)) {
    throw new TypeError("unsupported contract schema");
  }
}

function encodeRow(row) {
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
}

function decodeLine(line) {
  if (outputs) {
    const value = outputs.nativeValue(line, contract.result);
    const payload = outputs.unpack(value, contract.result);
    if (payload) validate(payload.value, payload.type, fullRange, false);
    return value;
  }
  if (contract.result === "i64" && !/^-?(?:0|[1-9][0-9]*)$/.test(line)) {
    throw new Error("expected integral native output");
  }
  const value = JSON.parse(line);
  validate(value, contract.result, fullRange, false);
  return value;
}

export function port(...args) {
  return batch([args])[0];
}

// Persistent line-delimited worker: avoids spawning a new process per call.
export function openSession() {
  checkPlatform();
  verifyRunner();
  const child = spawn(runner, ["--serve"], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let closed = false;
  let failure = null;
  let pendingText = "";
  const waiters = [];
  let stderr = "";
  const failAll = (err) => {
    failure ??= err;
    while (waiters.length) waiters.shift().reject(failure);
  };
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
    failAll(new Error("unexpected native stderr: " + stderr.slice(0, 200)));
  });
  child.on("error", failAll);
  child.on("close", (status) => {
    closed = true;
    if (waiters.length)
      failAll(new Error("Blood worker exited early (" + status + ")"));
  });
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    pendingText += chunk;
    while (true) {
      const nl = pendingText.indexOf("\n");
      if (nl === -1) break;
      const line = pendingText.slice(0, nl);
      pendingText = pendingText.slice(nl + 1);
      const next = waiters.shift();
      if (!next) {
        failAll(new Error("unexpected extra native output line"));
        return;
      }
      try {
        next.resolve(decodeLine(line));
      } catch (err) {
        next.reject(err);
      }
    }
  });
  function call(...args) {
    if (failure) return Promise.reject(failure);
    if (closed) return Promise.reject(new Error("Blood worker is closed"));
    let payload;
    try {
      payload = JSON.stringify(encodeRow(args)) + "\n";
    } catch (err) {
      return Promise.reject(err);
    }
    return new Promise((resolve, reject) => {
      waiters.push({ resolve, reject });
      child.stdin.write(payload);
    });
  }
  async function callBatch(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      throw new TypeError("expected a nonempty batch");
    }
    return Promise.all(rows.map((row) => call(...row)));
  }
  function close() {
    if (closed) return Promise.resolve();
    return new Promise((resolve) => {
      child.once("close", resolve);
      child.stdin.end();
    });
  }
  return { call, batch: callBatch, close };
}
