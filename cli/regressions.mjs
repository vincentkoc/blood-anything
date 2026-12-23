import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { inputs, results } from "./contract.mjs";
import { ensure, save } from "./system.mjs";

const key = (row) => JSON.stringify(row);
export function regressions(baseline, meta) {
  const failures = baseline.regressions ?? [];
  ensure(
    Array.isArray(failures) && failures.length <= 256,
    "invalid regression history",
  );
  if (failures.length) {
    inputs(
      failures.map((item) => item.args),
      meta,
      meta.int_range,
    );
    results(
      failures.map((item) => item.expected),
      failures.length,
      meta.result,
    );
  }
  return failures;
}

export function retain(target, report, calls, expected) {
  const failure = report.first_mismatch ?? report.first_violation;
  if (!failure) return;
  const index = calls.findIndex((row) => key(row) === key(failure.args));
  ensure(index >= 0, "counterexample missing from the trial");
  const history = regressions(target.baseline, target);
  if (
    [...target.rows, ...history.map((item) => item.args)].some(
      (row) => key(row) === key(failure.args),
    )
  )
    return;
  ensure(
    history.length < 256,
    "regression limit reached; review and record a new baseline",
  );
  const entry = { args: calls[index], expected: expected[index] };
  save(join(target.dir, "baseline.json"), {
    ...target.baseline,
    regressions: [...history, entry],
  });
}

export function includeRegressions(target, plan) {
  const seen = new Set(plan.calls.map(key));
  const extra = [];
  for (const { args } of regressions(target.baseline, target)) {
    if (seen.has(key(args))) continue;
    seen.add(key(args));
    extra.push(args);
  }
  if (!extra.length) return plan;
  return {
    ...plan,
    calls: [...plan.calls, ...extra],
    groups: { ...plan.groups, regression: extra.length },
    distinct: seen.size,
  };
}

export function verifyRegressions(target, calls, expected) {
  const history = regressions(target.baseline, target);
  if (!history.length) return;
  const actual = new Map(calls.map((row, i) => [key(row), expected[i]]));
  for (const item of history) {
    ensure(
      isDeepStrictEqual(actual.get(key(item.args)), item.expected),
      "source changed on a previously failing input",
    );
  }
}
