import { test } from "node:test";
import assert from "node:assert/strict";
import { render } from "../../cli/main.mjs";

test("console comparisons expose counterexamples, denominator and exact rerun parameters", () => {
  const report = {
    status: "FAIL",
    mode: "gate",
    total: 6,
    matched: 5,
    seed: 0,
    requested_per_group: 2,
    groups: { recorded: 2, fresh: 2, near: 2 },
    first_mismatch: { args: [false, 9], expected: true, actual: false },
  };
  assert.match(
    render(report),
    /gate: FAIL  5\/6 match \(2 recorded, 2 fresh, 2 near\)/,
  );
  assert.ok(render(report).includes("--seed 0 --count 2"));
  assert.match(render(report), /false,9/);
  assert.equal(
    render({ status: "OK", results: [false, 9] }),
    "results [false,9]",
  );
  assert.match(
    render({ status: "OK", units: [], counts: {} }),
    /no workspaces/,
  );
  assert.match(
    render({
      status: "OK",
      stage: "recorded",
      directory: "a b",
      next: ["blood-anything", "gate", "a b", "--json"],
    }),
    /gate 'a b'/,
  );
});
