import { test } from "node:test";
import assert from "node:assert/strict";
import { compare } from "../../cli/compare.mjs";
import { coverage } from "../../cli/confidence.mjs";
import { verifyRegressions } from "../../cli/regressions.mjs";

test("a success never matches an error carrying the same payload", () => {
  const calls = [[1], [2], [3], [4]];
  const expected = [{ ok: "v" }, { err: "v" }, { err: "v" }, { ok: "" }];
  const type = "Result<str, str>";
  const run = (values) =>
    compare(calls, expected, values, { recorded: 2, near: 2 }, type);
  assert.equal(run(structuredClone(expected)).status, "PASS");
  const wrong = run([{ ok: "v" }, { ok: "v" }, { err: "other" }, { ok: "" }]);
  assert.equal(wrong.status, "FAIL");
  assert.equal(wrong.matched, 2);
  assert.deepEqual(wrong.first_mismatch.expected, { err: "v" });
  const unit = {
    result: type,
    types: ["i64"],
    rows: calls,
    expected,
    baseline: { regressions: [{ args: [2], expected: { err: "v" } }] },
  };
  verifyRegressions(unit, calls, expected);
  assert.throws(() =>
    verifyRegressions(unit, calls, [
      { ok: "v" },
      { ok: "v" },
      ...expected.slice(2),
    ]),
  );
  const info = coverage(unit);
  assert.equal(info.distinct_results, 3);
  assert.deepEqual(info.variants, { ok: 2, err: 2 });
  assert.ok(
    coverage(unit, [[1]], [{ ok: "v" }]).warnings.includes(
      "no err outcome observed",
    ),
  );
});

test("absent, false and zero remain distinguishable", () => {
  const result = compare(
    [[0], [1]],
    [null, false],
    [false, null],
    { recorded: 2 },
    "Option<bool>",
  );
  assert.equal(result.matched, 0);
  const info = coverage({
    result: "Option<i64>",
    types: ["i64"],
    rows: [[1], [2], [3]],
    expected: [null, 0, 0],
  });
  assert.deepEqual(info.variants, { none: 1, some: 2 });
  assert.equal(info.distinct_results, 2);
});
