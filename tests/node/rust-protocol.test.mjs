import { test } from "node:test";
import assert from "node:assert/strict";
import { encode, decode } from "../../cli/rust/protocol.mjs";

const token = Buffer.alloc(16, 3);
const frame = (bytes) => Buffer.concat([token, Buffer.from(bytes), token]);
test("Rust driver preserves signed endpoints, booleans, UTF-8 and embedded delimiters", () => {
  const pairs = [
    ["i64", [-2147483648, 2147483647, -12, 0]],
    ["bool", [false, true]],
    ["str", ["", "\ufeffx", "🙂", 'x\n\t"', "a\u0000b"]],
  ];
  for (const [type, values] of pairs) {
    const bytes = encode(
      values.map((x) => [x]),
      token,
    );
    assert.equal(bytes.readUInt32LE(16), values.length);
    assert.deepEqual(
      decode(frame(bytes.subarray(20)), values.length, type, token),
      values,
    );
  }
  assert.deepEqual(
    [...encode([[true, -1, "🙂"]], token).subarray(16)],
    [1, 0, 0, 0, 1, 255, 255, 255, 255, 4, 0, 0, 0, 240, 159, 153, 130],
  );
});
test("Rust observation rejects noise, truncated data, unknown values and malformed text", () => {
  for (const [type, data] of [
    ["i64", frame([1, 2, 3])],
    ["str", frame([255, 255, 255, 255])],
    ["str", frame([1, 0, 0, 0, 255])],
    ["bool", frame([2])],
    ["bool", frame([0, 1])],
    ["bool", Buffer.concat([Buffer.from("noise"), frame([0])])],
    ["bool", Buffer.concat([frame([0]), Buffer.from("noise")])],
  ]) {
    assert.throws(() => decode(data, 1, type, token));
  }
});
