import { outcome } from "./outcomes.mjs";
import { routeStatus } from "./route.mjs";
import { approved } from "./gate.mjs";
import { load } from "./workspace.mjs";
import { js } from "./syntax.mjs";

export function coverage(
  target,
  rows = target.rows,
  expected = target.expected,
) {
  const distinct = new Set(rows.map((row) => JSON.stringify(row))).size;
  const warnings = [];
  if (distinct < rows.length)
    warnings.push(rows.length - distinct + " repeated calls");
  const columns = target.types.map((type, i) => {
    const values = new Set(rows.map((row) => row[i]));
    const summary = { argument: i, type, distinct: values.size };
    if (values.size === 1) warnings.push("a" + i + " never varies");
    if (type === "i64") {
      let min = Infinity,
        max = -Infinity;
      for (const value of values) {
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      Object.assign(summary, { min, max, includes_zero: values.has(0) });
      if (min < 0 && max > 0 && !values.has(0))
        warnings.push("a" + i + " crosses zero without testing zero");
    }
    if (type === "str") {
      Object.assign(summary, {
        empty: values.has(""),
        unicode: false,
        supplementary: false,
      });
      for (const value of values) {
        summary.unicode ||= /[^\x00-\x7f]/u.test(value);
        summary.supplementary ||= /[\u{10000}-\u{10ffff}]/u.test(value);
      }
      if (!summary.empty) warnings.push("a" + i + " lacks an empty string");
      if (!summary.unicode) warnings.push("a" + i + " uses only ASCII");
      if (js(target.language) && !summary.supplementary)
        warnings.push("a" + i + " lacks a UTF-16 surrogate pair");
    }
    return summary;
  });
  const results = new Set(expected.map((v) => JSON.stringify(v))).size;
  const shape = outcome(target.result);
  let variants;
  if (shape) {
    variants =
      shape.kind === "option" ? { none: 0, some: 0 } : { ok: 0, err: 0 };
    for (const value of expected) {
      const key =
        shape.kind === "option"
          ? value === null
            ? "none"
            : "some"
          : Object.keys(value)[0];
      variants[key]++;
    }
    for (const [key, count] of Object.entries(variants))
      if (!count) warnings.push("no " + key + " outcome observed");
  }
  if (results === 1) warnings.push("only one result observed");
  return {
    status: "OK",
    function: target.function,
    recorded: rows.length,
    distinct,
    arguments: columns,
    distinct_results: results,
    ...(variants ? { variants } : {}),
    warnings,
    scope: "recorded inputs and outputs",
  };
}

export function confidence(dir) {
  const { target, report, calls, expected } = approved(dir);
  const recorded = coverage(target);
  const checked = {
    ...coverage(target, calls, expected),
    scope: "recorded and generated calls",
  };
  const warnings = [...target.snapshot.warnings, ...checked.warnings];
  const routing = js(target.language) ? routeStatus(dir) : null;
  if (routing?.status === "ERROR")
    warnings.push(
      "wrapped caller route is stale or invalid. Disable before reviewing a new route.",
    );
  if (target.int_range)
    warnings.push(
      "integer arguments restricted to " + JSON.stringify(target.int_range),
    );
  if (!target.properties) warnings.push("no frozen properties");
  if (!report.native_tests) warnings.push("no port_tests.blood");
  const complete =
    report.domain_size !== null && report.distinct === report.domain_size;
  if (
    !complete &&
    ["fresh", "near"].some((k) => report.groups[k] < report.requested_per_group)
  )
    warnings.push("held-out group smaller than requested");
  const domain = !complete
    ? "sampled"
    : target.types.every((t) => t === "bool")
      ? "all boolean combinations"
      : "all inputs in declared range";
  return {
    status: "PASS",
    gate: report,
    routing,
    coverage: recorded,
    checked,
    domain,
    warnings,
    source_files: Object.keys(target.snapshot.files).length,
    scope: "declared return values in this workspace",
  };
}

export const confidenceCommands = {
  coverage: [
    "DIR",
    "Inspect recorded arguments, duplicates and missing edges",
    {},
    ([dir]) => coverage(load(dir)),
  ],
  confidence: [
    "DIR",
    "Compare observed and verified coverage under a current approval",
    {},
    ([dir]) => confidence(dir),
  ],
};
