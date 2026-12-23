import { paired } from "./paired.mjs";
import { integer } from "./probes.mjs";
import { ensure } from "./system.mjs";

export function batchSizes(input) {
  const sizes = input
    .split(",")
    .map((size) => integer(size, "batch size", 1, 10000));
  ensure(
    sizes.length >= 2 &&
      sizes.length <= 10 &&
      sizes.every((n, i) => !i || n > sizes[i - 1]),
    "use 2–10 strictly increasing --batch-sizes such as 1,10,50,100",
  );
  return sizes;
}

// A single favorable endpoint cannot establish a sustained crossover.
// Require a majority of paired wins as well as favorable medians throughout.
export function sustainedFrom(sweep) {
  let start = sweep.length;
  for (let i = sweep.length - 1; i >= 0; i--) {
    const { rounds, original_ms, native_ms, native_wins } = sweep[i];
    if (rounds < 3 || native_ms >= original_ms || native_wins <= rounds / 2)
      break;
    start = i;
  }
  return sweep.length - start >= 2 ? sweep[start].calls_per_batch : null;
}

export function measureSweep(
  { original, native },
  rows,
  expected,
  sizes,
  rounds,
  now,
) {
  ensure(
    rows.length > 0 && rows.length === expected.length,
    "missing benchmark cases",
  );
  const sweep = sizes.map((size) => {
    const input = Array.from({ length: size }, (_, i) => rows[i % rows.length]);
    const answers = Array.from(
      { length: size },
      (_, i) => expected[i % rows.length],
    );
    const timing = paired(
      { original: () => original(input), native: () => native(input) },
      answers,
      rounds,
      now,
    );
    const times = timing.samples_ms;
    const native_wins = times.native.filter(
      (ms, index) => ms < times.original[index],
    ).length;
    return {
      ...timing,
      native_wins,
      repeated_positions: Math.max(0, size - rows.length),
    };
  });
  return {
    population: rows.length,
    sweep,
    sustained_from: sustainedFrom(sweep),
  };
}
