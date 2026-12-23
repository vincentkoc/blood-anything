import { test } from "node:test";
import assert from "node:assert/strict";
import { confidence, coverage } from "../../cli/confidence.mjs";
import { gate } from "../../cli/gate.mjs";
import { fixture } from "./fixture.mjs";

test("recording warnings separate repeated calls, constant results and string risks", () => {
  const target = {
    language: "javascript",
    types: ["str", "i64", "bool"],
    rows: [
      ["a", -1, true],
      ["a", -1, true],
      ["猫", 1, true],
    ],
    expected: [false, false, false],
  };
  const result = coverage(target);
  assert.equal(result.distinct, 2);
  assert.equal(result.warnings.length, 6);
  assert.equal(result.arguments[0].unicode, true);
  assert.equal(result.arguments[0].supplementary, false);
  assert.equal(result.arguments[1].includes_zero, false);
  assert.ok(!JSON.stringify(result).includes("猫"));
});
test("only explicit finite domains may claim complete input coverage", async (t) => {
  const { dir } = await fixture(t, undefined, { "int-range": "-3..4" });
  assert.throws(() => confidence(dir));
  await gate(dir, { seed: 82, count: 10 });
  const report = confidence(dir);
  assert.equal(report.domain, "all inputs in declared range");
  assert.equal(report.checked.distinct, 8);
  assert.ok(report.coverage.distinct < 8);
  assert.ok(report.warnings.includes("no frozen properties"));
});
