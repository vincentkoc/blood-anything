import { test } from "node:test";
import assert from "node:assert/strict";
import { render } from "../../cli/main.mjs";

test("interactive self-test and mutation summaries expose uncertainty and precise failures", () => {
  const report = render({
    status: "FAIL",
    languages: ["go"],
    passed: 1,
    total: 2,
    checks: [
      { scenario: "positive", language: "go", passed: true },
      {
        scenario: "negative",
        language: "go",
        passed: false,
        error: "wrong reason",
      },
    ],
  });
  assert.match(report, /1\/2/);
  assert.match(report, /go.*negative.*wrong reason/);
  assert.ok(!report.includes("positive"));
  const variants = render({
    mode: "mutation",
    status: "OK",
    detected: 1,
    conclusive: 2,
    counts: { recorded: 1, additional: 0, survived: 1, inconclusive: 2 },
    truncated: true,
    trials: [],
  });
  assert.match(variants, /2 inconclusive/);
  assert.match(variants, /limit/);
});
