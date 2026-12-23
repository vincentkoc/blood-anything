import assert from "node:assert/strict";
import { test } from "node:test";
import { order } from "../../cli/order.mjs";

test("local dependencies come first, with cycles kept together and stable ties", () => {
  const graph = new Map([
    ["top", ["a", "a", "z"]],
    ["z", []],
    ["a", ["b", "leaf"]],
    ["leaf", []],
    ["b", ["a"]],
    ["self", ["self"]],
  ]);
  const steps = order(graph);
  assert.deepEqual(steps, order(new Map([...graph].reverse())));
  assert.deepEqual(
    steps.map((s) => [s.wave, s.files.join(","), s.cycle]),
    [
      [1, "leaf", false],
      [1, "self", true],
      [1, "z", false],
      [2, "a,b", true],
      [3, "top", false],
    ],
  );
  assert.deepEqual(steps[3].dependencies, ["leaf"]);
  assert.throws(
    () => order(new Map([["entry", ["outside"]]])),
    /unknown dependency/,
  );
  assert.deepEqual(order(new Map()), []);
});
test("deep import chains do not depend on JavaScript call stack size", () => {
  const edges = new Map(
    Array.from({ length: 15000 }, (_, i) => [
      String(i),
      i ? [String(i - 1)] : [],
    ]),
  );
  const steps = order(edges);
  assert.equal(steps.at(-1).wave, edges.size);
  assert.deepEqual(steps[0].files, ["0"]);
});
