import { test } from "node:test";
import assert from "node:assert/strict";
import { perturb } from "../../cli/canary.mjs";
import { results } from "../../cli/contract.mjs";
import { minimize } from "../../cli/shrink.mjs";

test("negative controls preserve each declared output contract", () => {
  for (const [type, values] of [
    ["Option<bool>", [false, true, null]],
    ["Option<str>", [null, "", "🦊"]],
    ["Option<i64>", [0, -1, 2147483647, null]],
    ["Result<i64, str>", [{ ok: 0 }, { err: "bad" }]],
    ["Result<bool, i64>", [{ ok: false }, { err: 2147483647 }]],
  ]) {
    for (const value of values) {
      const changed = perturb(value, type);
      assert.equal(results([changed], 1, type), type);
      assert.notDeepEqual(changed, value);
    }
  }
});

test("reduction preserves the direction of the tag mismatch and ignores equal clones", () => {
  const first = { args: [120], expected: { err: 1 }, actual: { ok: 1 } };
  const { best } = minimize(first, null, 900, (rows) => ({
    expected: rows.map(([n]) => (n >= 20 ? { err: 1 } : { ok: 1 })),
    actual: rows.map(([n]) => (n > 5 && n < 20 ? { err: 1 } : { ok: 1 })),
  }));
  assert.deepEqual(best.args, [20]);
  const absent = { args: [20], expected: null, actual: 0 };
  const reduced = minimize(absent, null, 300, (rows) => ({
    expected: rows.map(([n]) => (n >= 7 ? null : 1)),
    actual: rows.map(() => 0),
  }));
  assert.deepEqual(reduced.best.args, [7]);
});
