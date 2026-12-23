import { test } from "node:test";
import assert from "node:assert/strict";
import { decode } from "../../cli/rust/protocol.mjs";
const nonce = Buffer.alloc(16, 5);
const frame = (bytes) => Buffer.concat([nonce, Buffer.from(bytes), nonce]);

test("the Rust wire protocol keeps tags separate from length and integer fields", () => {
  const values = decode(frame([0, 1, 1, 1, 0]), 3, "Option<bool>", nonce);
  assert.deepEqual(values, [null, true, false]);
  const raw = frame([
    0,
    0,
    0,
    0,
    128,
    1,
    4,
    0,
    0,
    0,
    ...Buffer.from("🙂"),
    1,
    0,
    0,
    0,
    0,
  ]);
  assert.deepEqual(decode(raw, 3, "Result<i64, str>", nonce), [
    { ok: -2147483648 },
    { err: "🙂" },
    { err: "" },
  ]);
  assert.deepEqual(
    decode(frame([0, 0, 1, 0]), 2, "Result<bool, bool>", nonce),
    [{ ok: false }, { err: false }],
  );
});

test("unknown tags, missing payloads, trailing values and malformed UTF-8 invalidate Rust outcomes", () => {
  for (const [type, bytes] of [
    ["Option<i64>", [2]],
    ["Option<str>", [1]],
    ["Option<bool>", [0, 1]],
    ["Result<i64, str>", [3, 1, 0, 0, 0]],
    ["Result<i64, str>", [1, 1, 0, 0, 0, 255]],
    ["Result<i64, bool>", [1, 2]],
    ["Result<bool, bool>", [0, 0, 1, 0]],
  ])
    assert.throws(() => decode(frame(bytes), 1, type, nonce), type);
});
