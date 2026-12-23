import { isDeepStrictEqual } from "node:util";
import { ensure } from "./system.mjs";

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function paired(
  { original, native },
  expected,
  rounds,
  now = () => performance.now(),
) {
  ensure(
    Array.isArray(expected) && expected.length > 0,
    "benchmark needs expected answers",
  );
  ensure(
    Number.isSafeInteger(rounds) && rounds > 0 && rounds <= 31,
    "expected 1 to 31 rounds",
  );
  const tasks = { original, native };
  const samples = { original: [], native: [] };
  // Always run the exact same serial batch. Validation is outside both timed regions.
  function run(side, warmup = false) {
    const start = now();
    const values = tasks[side]();
    const duration = now() - start;
    ensure(
      isDeepStrictEqual(values, expected),
      side + " answers changed during benchmark",
    );
    ensure(
      Number.isFinite(duration) && duration > 0,
      "invalid benchmark duration",
    );
    if (!warmup) samples[side].push(duration);
  }
  run("original", true);
  run("native", true);
  for (let round = 0; round < rounds; round++) {
    run(round % 2 ? "native" : "original");
    run(round % 2 ? "original" : "native");
  }
  const original_ms = median(samples.original),
    native_ms = median(samples.native);
  return {
    rounds,
    calls_per_batch: expected.length,
    warmup_pairs: 1,
    concurrent_batches: 1,
    original_ms,
    native_ms,
    original_over_native: original_ms / native_ms,
    samples_ms: samples,
  };
}
