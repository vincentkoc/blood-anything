import { test } from "node:test";
import assert from "node:assert/strict";
import { batchSizes, measureSweep, sustainedFrom } from "../../cli/sweep.mjs";

test("size order, count and work are bounded", () => {
  assert.deepEqual(batchSizes("1,3,10000"), [1, 3, 10000]);
  for (const x of [
    "2",
    "1,",
    "-1,10",
    "1,2,1",
    "1,1",
    "1,1e3",
    "1,10001",
    "1,2,3,4,5,6,7,8,9,10,11",
  ])
    assert.throws(() => batchSizes(x), /batch/);
});
test("timings cycle the same rows, validate every pair and report repeats explicitly", () => {
  const seen = [];
  let ms = 0;
  const driver = (name, cost) => (rows) => {
    seen.push([name, rows]);
    ms += cost;
    return rows.map(([x]) => x + 1);
  };
  const rows = [[1], [2]];
  const result = measureSweep(
    { original: driver("source", 3), native: driver("blood", 2) },
    rows,
    [2, 3],
    [1, 3],
    3,
    () => ms,
  );
  assert.equal(result.population, 2);
  assert.equal(result.sustained_from, 1);
  assert.deepEqual(
    result.sweep.map((s) => s.repeated_positions),
    [0, 1],
  );
  assert.deepEqual(
    result.sweep.map((s) => s.native_wins),
    [3, 3],
  );
  assert.equal(seen.length, 16);
  assert.deepEqual(
    seen.slice(8).map(([, r]) => r),
    Array(8).fill([[1], [2], [1]]),
  );
  assert.deepEqual(
    seen.slice(0, 6).map(([label]) => label),
    ["source", "blood", "source", "blood", "blood", "source"],
  );
  let calls = 0;
  assert.throws(
    () =>
      measureSweep(
        {
          original: driver("source", 3),
          native: (r) => {
            ms += 2;
            if (++calls === 8) return [2, 3, 3];
            return r.map(([n]) => n + 1);
          },
        },
        rows,
        [2, 3],
        [1, 3],
        3,
        () => ms,
      ),
    /answers changed/,
  );
});
test("one fast endpoint, ties or a weak pair count do not earn a crossover", () => {
  const sample = (n, overrides = {}) => ({
    rounds: 5,
    original_ms: 2,
    native_ms: 1,
    native_wins: 4,
    calls_per_batch: n,
    ...overrides,
  });
  for (const miss of [
    { native_ms: 2 },
    { native_wins: 2 },
    { rounds: 2 },
    { native_ms: 3 },
  ]) {
    assert.equal(sustainedFrom([sample(1), sample(8, miss), sample(32)]), null);
    assert.equal(sustainedFrom([sample(1, miss), sample(8), sample(32)]), 8);
    assert.equal(sustainedFrom([sample(1), sample(8), sample(32, miss)]), null);
  }
});
