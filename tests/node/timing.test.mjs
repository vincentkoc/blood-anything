import { test } from "node:test";
import assert from "node:assert/strict";
import { timer } from "../../cli/workload/timing.mjs";

test("ESM profiling keeps overlapping inclusive times and never returns arguments", () => {
  let tick = 0n;
  const clock = timer(
    ["base", "wrap", "idle"].map((name, i) => ({
      name,
      line: i + 1,
      file: "app.mjs",
    })),
    () => tick,
  );
  const base = clock.wrap(function (n) {
    tick += 2000000n;
    return n + this.extra;
  }, 0);
  const caller = clock.wrap((n) => {
    tick += 3000000n;
    return base.call({ extra: "x" }, n);
  }, 1);
  assert.equal(caller("local"), "localx");
  assert.equal(base.call({ extra: 1 }, 3), 4);
  tick += 5000000n;
  assert.deepEqual(clock.finish(), [
    0.012,
    [
      ["app.mjs", 1, "base", 2, 0.004],
      ["app.mjs", 2, "wrap", 1, 0.005],
    ],
  ]);
});
test("a thrown call still belongs to the observed workload", () => {
  let tick = 0n;
  const clock = timer(
    [{ name: "calculate", line: 3, file: "calc.mjs" }],
    () => tick++,
  );
  const wrapped = clock.wrap(() => {
    throw new RangeError("private");
  }, 0);
  assert.throws(() => wrapped(), RangeError);
  assert.deepEqual(clock.finish()[1], [["calc.mjs", 3, "calculate", 1, 1e-9]]);
});
