import assert from "node:assert/strict";
import { test } from "node:test";
import {
  header,
  inputs,
  results,
  samples,
  signature,
  inputDigest,
} from "../../cli/contract.mjs";

test("exact column types, arity and signed limits", () => {
  const shape = signature({
    params: [{ type: "int" }, { type: "boolean" }],
    result: "string",
  });
  assert.deepEqual(shape, { types: ["i64", "bool"], result: "str" });
  assert.equal(header(shape), "pub fn port(a0: i64, a1: bool) -> str");
  assert.deepEqual(
    inputs([
      [-2147483648, true],
      [2147483647, false],
    ]),
    shape.types,
  );
  for (const bad of [
    [],
    [[]],
    null,
    [[false], [0]],
    [[null]],
    [[1], [1, 2]],
    [[1.1]],
    [[2147483648]],
    [[-0]],
    [["\ud800"]],
    [["a\0b"]],
    [[{}]],
    [[[1]]],
  ]) {
    assert.throws(() => inputs(bad));
  }
  assert.throws(() => inputs([[4, true]], shape, [0, 3]), /outside/);
  assert.throws(() => inputs([["n"]], null, [0, 3]), /requires/);
  assert.throws(() => inputs([[4, true]], shape, [4, 3]), /range/);
  assert.throws(() => results([false, 0], 2));
  assert.throws(() => results([-0], 1));
  assert.throws(() => signature({ params: [] }, "str->bool"), /arity/);
  assert.throws(() => signature({ params: [{}] }, "float->bool"), /annotation/);
});

test("bounded starter samples cover late columns and preserve approved ranges", () => {
  const contract = {
    types: Array(50).fill("bool").concat("i64", "str"),
    result: "str",
  };
  const cases = samples(contract, [500, 502]);
  assert.ok(cases.length <= 31);
  assert.equal(new Set(cases.map((c) => c[50])).size, 2);
  assert.deepEqual(inputs(cases, contract, [500, 502]), contract.types);
  assert.ok(cases.some((c) => c[51] === "a🙂"));
});

test("version 1 recorder compatibility includes astral characters", () => {
  assert.equal(
    inputDigest([[1, false, "a🙂\né\u007f"]]),
    "8633fa6a8eaf4de8d96442f4cf4592252bd5988b21276e7cb6bfc14c5523a6cb",
  );
});
