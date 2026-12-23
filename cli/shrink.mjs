import { isDeepStrictEqual as equal } from "node:util";
import { join } from "node:path";
import { locked, load } from "./workspace.mjs";
import { inputs, limits } from "./contract.mjs";
import { ensure, readJson, scratch } from "./system.mjs";
import { unchanged } from "./compare.mjs";
import { currentVerifier } from "./verifier.mjs";
import { integer } from "./probes.mjs";
import { observe } from "./observe.mjs";
import { compilePort, replay } from "./native.mjs";

function* simpler(value, range) {
  if (typeof value === "boolean") {
    if (value) yield false;
    return;
  }
  if (typeof value === "number") {
    const [lo, hi] = limits(range);
    const zero = Math.max(lo, Math.min(0, hi));
    if (value === zero) return;
    yield zero;
    const sign = Math.sign(value - zero);
    const distance = Math.abs(value - zero);
    if (distance > 1) yield zero + sign;
    for (let d = Math.floor(distance / 2); d > 0; d = Math.floor(d / 2))
      yield value - d * sign;
    return;
  }
  const chars = Array.from(value);
  if (!chars.length) return;
  yield "";
  for (
    let width = Math.ceil(chars.length / 2);
    width >= 1;
    width = Math.floor(width / 2)
  ) {
    for (let start = 0; start + width <= chars.length; start += width)
      yield chars.toSpliced(start, width).join("");
    if (chars.length % width !== 0) yield chars.slice(0, -width).join("");
  }
}

function* reduced(args, range) {
  for (let i = 0; i < args.length; i++) {
    for (const value of simpler(args[i], range)) yield args.with(i, value);
  }
}

function variant(value) {
  if (value === null) return "none";
  return typeof value === "object" ? Object.keys(value)[0] : typeof value;
}
function sameFailure(first, expected, actual) {
  if (equal(expected, actual)) return false;
  if (
    variant(first.expected) !== variant(expected) ||
    variant(first.actual) !== variant(actual)
  )
    return false;
  if (typeof expected === "object" || typeof actual === "object") return true;
  if (typeof expected === "boolean")
    return first.expected === expected && first.actual === actual;
  if (typeof expected === "number")
    return (
      Math.sign(expected - actual) === Math.sign(first.expected - first.actual)
    );
  return true;
}

export function minimize(first, range, budget, evaluate) {
  let best = first,
    trials = 0;
  const seen = new Set([JSON.stringify(first.args)]);
  while (trials < budget) {
    const rows = [];
    for (const row of reduced(best.args, range)) {
      const id = JSON.stringify(row);
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push(row);
      if (rows.length >= budget - trials) break;
    }
    if (!rows.length) break;
    const { expected, actual } = evaluate(rows);
    trials += rows.length;
    const match = rows.findIndex((_, i) =>
      sameFailure(first, expected[i], actual[i]),
    );
    if (match < 0) break;
    best = {
      args: rows[match],
      expected: expected[match],
      actual: actual[match],
    };
  }
  return {
    trials,
    best,
    reduced: best !== first,
    budget_exhausted: trials === budget,
  };
}

export function shrink([dir], flags = {}) {
  const budget = integer(flags.budget ?? 128, "--budget", 1, 1000);
  return locked(dir, async () => {
    const target = load(dir),
      receipt = readJson(join(dir, "gate.json"));
    ensure(
      receipt.status === "FAIL" && receipt.first_mismatch,
      "expected a failed gate or challenge with a return-value mismatch",
    );
    currentVerifier(receipt);
    for (const [key, hash] of Object.entries(target.hashes))
      ensure(receipt[key] === hash, "workspace changed since failure");
    const failure = receipt.first_mismatch;
    inputs([failure.args], target, target.int_range);
    await unchanged(target);
    const result = scratch((temp) => {
      const built = compilePort(temp, target, false);
      const evaluate = (rows) => ({
        expected: observe(
          target.source,
          target.function,
          rows,
          target,
          target.int_range,
        ),
        actual: replay(built.path, rows, target.result),
      });
      function reproduce(item) {
        const { expected, actual } = evaluate([item.args]);
        ensure(
          equal(expected[0], item.expected) &&
            equal(actual[0], item.actual) &&
            !equal(actual[0], expected[0]),
          "mismatch does not reproduce in isolation",
        );
      }
      reproduce(failure);
      const result = minimize(failure, target.int_range, budget, evaluate);
      reproduce(result.best);
      return result;
    });
    await unchanged(target);
    return { status: "REPRODUCED", first: failure, ...result };
  });
}

export const shrinkCommands = {
  shrink: [
    "DIR",
    "Reduce a reproducible mismatch without editing the gate or inputs",
    {
      budget: {
        type: "string",
        description: "Candidate call limit, 1–1000 (default 128)",
      },
    },
    shrink,
  ],
};
