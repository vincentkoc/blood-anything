import { resolve } from "node:path";
import { realpathSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { results } from "./contract.mjs";
import { ensure, scratch } from "./system.mjs";
import { load, locked } from "./workspace.mjs";
import { withObserver, runtimeVersion } from "./observe.mjs";
import { compilePort, replay } from "./native.mjs";
import { sourceSnapshot } from "./dependencies.mjs";
import { evaluate } from "./properties.mjs";

export async function unchanged(target) {
  if (target.workload_snapshot)
    ensure(
      isDeepStrictEqual(
        await sourceSnapshot(
          resolve(realpathSync(target.dir), target.workload_file),
        ),
        target.workload_snapshot,
      ),
      "workload dependencies changed since capture",
    );
  ensure(
    runtimeVersion(target.language) === target.runtime,
    "source runtime changed since capture",
  );
  ensure(
    isDeepStrictEqual(await sourceSnapshot(target.source), target.snapshot),
    "source dependency graph changed since capture",
  );
  ensure(
    isDeepStrictEqual(load(target.dir).hashes, target.hashes),
    "workspace changed during comparison",
  );
}

export function required(target) {
  ensure(
    target.required_properties === undefined ||
      isDeepStrictEqual(target.properties, target.required_properties),
    "requested properties are missing or differ from the bridge",
  );
}

export function compare(calls, expected, actual, groups, result, trap) {
  results(expected, calls.length, result);
  if (trap) {
    ensure(actual.length === calls.length - 1, "invalid trap position");
    if (actual.length) results(actual, actual.length, result);
  } else results(actual, calls.length, result);
  const matched_by_group = {};
  let matched = 0,
    i = 0,
    first_mismatch = null,
    first_trap = null;
  for (const [group, size] of Object.entries(groups)) {
    ensure(
      Number.isSafeInteger(size) && size >= 0 && size <= calls.length - i,
      "invalid comparison groups",
    );
    let hits = 0;
    for (let n = 0; n < size; n++, i++) {
      if (trap && i === actual.length) {
        first_trap = {
          index: i,
          group,
          args: calls[i],
          expected: expected[i],
          trap,
        };
        first_mismatch ??= first_trap;
      } else if (isDeepStrictEqual(expected[i], actual[i])) {
        hits++;
      } else {
        first_mismatch ??= {
          index: i,
          group,
          args: calls[i],
          expected: expected[i],
          actual: actual[i],
        };
      }
    }
    matched_by_group[group] = hits;
    matched += hits;
  }
  ensure(i === calls.length, "incomplete comparison groups");
  return {
    status: first_mismatch ? "FAIL" : "PASS",
    groups,
    matched_by_group,
    total: i,
    matched,
    first_mismatch,
    ...(first_trap ? { first_trap } : {}),
  };
}

export function original(target, calls, repeat) {
  return withObserver(
    target.source,
    target.function,
    target,
    target.int_range,
    (batch) => {
      const answers = batch(calls);
      ensure(
        isDeepStrictEqual(
          answers.slice(0, target.rows.length),
          target.expected,
        ),
        "recorded answers differ from a fresh run of the source",
      );
      repeat?.(batch, calls, answers, "original");
      return answers;
    },
  );
}

export async function compareProperties(target, calls, expected, actual) {
  if (!target.properties) return null;
  return (
    (await evaluate(
      target.properties,
      calls,
      expected,
      "original",
      target.result,
    )) ??
    (await evaluate(target.properties, calls, actual, "port", target.result))
  );
}

export function diagnose(dir, mode) {
  return locked(dir, async () => {
    const target = load(dir);
    if (mode === "build") {
      const { compiler, binary_sha256 } = scratch((temp) =>
        compilePort(temp, target, false),
      );
      return { status: "BUILT", mode, compiler, binary_sha256 };
    }
    ensure(mode === "diff", "unknown diagnostic");
    required(target);
    await unchanged(target);
    const { rows } = target;
    const expected = original(target, rows);
    const actual = scratch((temp) =>
      replay(compilePort(temp, target, false).path, rows, target.result),
    );
    const report = compare(
      rows,
      expected,
      actual,
      { recorded: rows.length },
      target.result,
    );
    const first_violation = await compareProperties(
      target,
      rows,
      expected,
      actual,
    );
    await unchanged(target);
    if (first_violation) report.status = "FAIL";
    return { ...report, mode, int_range: target.int_range, first_violation };
  });
}

export const comparisonCommands = {
  build: [
    "DIR",
    "Check, lint and compile in a disposable Blood package",
    {},
    ([dir]) => diagnose(dir, "build"),
  ],
  diff: [
    "DIR",
    "Compare only the recorded rows without granting approval",
    {},
    ([dir]) => diagnose(dir, "diff"),
  ],
};
