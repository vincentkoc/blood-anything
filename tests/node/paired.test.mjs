import { test } from "node:test";
import assert from "node:assert/strict";
import { paired } from "../../cli/paired.mjs";

test("timing alternates sides, excludes the warmup pair and reports the median of each side", () => {
  const order = [];
  let clock = 0;
  function side(name, ...times) {
    return () => {
      order.push(name);
      clock += times.shift();
      return [false, 2];
    };
  }
  const report = paired(
    {
      original: side("o", 70, 4, 2, 17, 6),
      native: side("n", 100, 1, 3, 4, 2),
    },
    [false, 2],
    4,
    () => clock,
  );
  assert.equal(order.join(""), "ononnoonno");
  assert.equal(report.original_ms, 5);
  assert.equal(report.native_ms, 2.5);
  assert.equal(report.original_over_native, 2);
  assert.deepEqual(report.samples_ms.native, [1, 3, 4, 2]);
});

test("a mismatch, empty result or wrong type in any round discards all timings", () => {
  for (const fail of [1, 2, 3, 4, 5, 6]) {
    let tick = 0,
      invocations = 0;
    const run = () =>
      ++invocations === fail ? (fail % 2 ? [] : [0]) : [false];
    assert.throws(
      () => paired({ original: run, native: run }, [false], 2, () => tick++),
      /answers changed/,
    );
  }
  assert.throws(() => paired({}, [false], 0), /rounds/);
  assert.throws(() => paired({}, [], 1), /expected answers/);
});
