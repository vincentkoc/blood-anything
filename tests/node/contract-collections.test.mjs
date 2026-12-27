import assert from "node:assert/strict";
import { test } from "node:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import {
  inputs,
  matchesType,
  results,
  signature,
} from "../../cli/contract.mjs";
import { convert } from "../../cli/convert.mjs";

test("extended wire types validate f64 and Vec<T> strictly", () => {
  const shape = signature({ params: [{ type: "Vec<i64>" }], result: "f64" });
  assert.deepEqual(shape, { types: ["Vec<i64>"], result: "f64" });
  assert.deepEqual(inputs([[[1, -2, 3]], [[]]], { types: ["Vec<i64>"] }), [
    "Vec<i64>",
  ]);
  assert.throws(() => inputs([[["bad"]]], { types: ["Vec<i64>"] }));
  assert.throws(() => inputs([[NaN]], { types: ["f64"] }));
  assert.throws(() => inputs([[Infinity]], { types: ["f64"] }));
  assert.throws(() => inputs([[-0]], { types: ["f64"] }));
  assert.equal(matchesType([1.5], "Vec<i64>"), false);
  assert.equal(matchesType(["a", "b"], "Vec<str>"), true);
  assert.equal(results([1.5, 0], 2, "f64"), "f64");
  assert.throws(() => results([NaN], 1, "f64"));
});

test("real Blood port passes differential check for Vec<i64> -> i64", async (t) => {
  const { base, dir, src } = project(
    t,
    `export function sum(xs) {
  let acc = 0;
  for (const x of xs) acc += x;
  return acc;
}
`,
    "sum.mjs",
  );
  const cases = join(base, "cases.json");
  const port = join(base, "port.blood");
  writeFileSync(cases, JSON.stringify([[[1, 2, 3]], [[]], [[-5, 5, 10]]]));
  writeFileSync(
    port,
    `pub fn port(a0: Vec<i64>) -> i64 {
    let acc: i64 = 0
    for x in a0 {
        acc = acc + x
    }
    return acc
}
`,
  );
  const result = await convert([src, "sum", dir], {
    types: "Vec<i64>->i64",
    cases,
    port,
    seed: 19,
    count: 6,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
});

test("real Blood port passes differential check for f64 -> f64", async (t) => {
  const { base, dir, src } = project(
    t,
    "export function half(x) { return x * 0.5; }\n",
    "half.mjs",
  );
  const cases = join(base, "cases.json");
  const port = join(base, "port.blood");
  writeFileSync(cases, JSON.stringify([[0], [2], [-3.5]]));
  writeFileSync(
    port,
    "pub fn port(a0: f64) -> f64 {\n    return a0 * 0.5\n}\n",
  );
  const result = await convert([src, "half", dir], {
    types: "f64->f64",
    cases,
    port,
    seed: 23,
    count: 6,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
});

test("real Blood port passes differential check for Vec<str> -> i64", async (t) => {
  const { base, dir, src } = project(
    t,
    "export function count(xs) { return xs.length; }\n",
    "count.mjs",
  );
  const cases = join(base, "cases.json");
  const port = join(base, "port.blood");
  writeFileSync(cases, JSON.stringify([[[]], [["a", "b"]], [["🙂", "x", ""]]]));
  writeFileSync(
    port,
    "pub fn port(a0: Vec<str>) -> i64 {\n    return a0.len().to_i64()\n}\n",
  );
  const result = await convert([src, "count", dir], {
    types: "Vec<str>->i64",
    cases,
    port,
    seed: 29,
    count: 6,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
});
