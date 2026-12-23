import { approved } from "./gate.mjs";
import { compare } from "./compare.mjs";
import { outcome } from "./outcomes.mjs";
import { maximum } from "./contract.mjs";
import { replay } from "./native.mjs";
import { ensure } from "./system.mjs";

export function perturb(value, type) {
  const shape = outcome(type);
  if (shape?.kind === "result") {
    const [tag] = Object.keys(value);
    return { [tag]: perturb(value[tag]) };
  }
  if (shape?.kind === "option" && value === null)
    return { i64: 0, bool: false, str: "" }[shape.some];
  if (typeof value === "boolean") return !value;
  if (typeof value === "string") return value === "" ? "x" : "";
  return value === maximum ? value - 1 : value + 1;
}

export function canary([dir]) {
  const { path, target, report, calls, expected } = approved(dir);
  const actual = replay(path, calls, target.result);
  const control = compare(
    calls,
    expected,
    actual,
    report.groups,
    target.result,
  );
  ensure(
    control.status === "PASS",
    "approved executable no longer matches the control",
  );
  const altered = expected.map((value) => perturb(value, target.result));
  const negative = compare(
    calls,
    altered,
    actual,
    report.groups,
    target.result,
  );
  ensure(
    approved(dir).report.gate_id === report.gate_id,
    "gate changed during canary",
  );
  return {
    status:
      negative.matched === 0 && negative.status === "FAIL" ? "PASS" : "FAIL",
    mode: "canary",
    int_range: target.int_range,
    control_matches: control.matched,
    perturbed: altered.length,
    rejected: negative.total - negative.matched,
    false_matches: negative.matched,
    scope: "Typed answer comparison using the exact approved input sequence",
  };
}

export const canaryCommands = {
  canary: [
    "DIR",
    "Verify real answers and reject in-memory controls with every answer changed",
    {},
    canary,
  ],
};
