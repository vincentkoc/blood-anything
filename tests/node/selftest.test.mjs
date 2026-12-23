import { test } from "node:test";
import assert from "node:assert/strict";
import { selftest, expectedError } from "../../cli/selftest.mjs";

test("an unrelated failure never counts as detecting a planted bug", () => {
  assert.equal(
    expectedError(() => {
      throw Error("build unavailable");
    }, /wrong type/),
    false,
  );
  assert.equal(
    expectedError(() => false, /wrong type/),
    false,
  );
});
test("native verifier drill requires specific fault classifications and successful repair", async () => {
  const result = await selftest([]);
  assert.deepEqual(
    result.checks.filter((c) => !c.passed),
    [],
  );
  assert.equal(result.status, "PASS");
  assert.ok(result.total >= 18);
  for (const scenario of [
    "memorized answers",
    "inclusive boundary",
    "correct implementation",
    "approved repair",
    "interrupted approval",
    "independent client replay",
    "altered offline evidence",
    "offline threshold mismatch",
  ]) {
    assert.ok(result.checks.some((row) => row.scenario === scenario));
  }
});
