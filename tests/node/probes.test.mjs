import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { test } from "node:test";
import { inputs } from "../../cli/contract.mjs";
import {
  probes,
  rangeFlag,
  settings,
  lengthEdges,
  domainSize,
} from "../../cli/probes.mjs";

test("probes preserve repeats and partition fresh and one-column calls", () => {
  const rows = [
    [0, true, "🙂"],
    [1, false, ""],
    [0, true, "🙂"],
  ];
  const opts = { count: 80, seed: 73 };
  const p = probes(rows, opts, [
    [0, 5000],
    [2, "éééé"],
  ]);
  assert.deepEqual(
    p,
    probes(rows, opts, [
      [0, 5000],
      [2, "éééé"],
    ]),
  );
  assert.equal(p.calls.length, 163);
  assert.equal(p.distinct, 162);
  const near = p.calls.slice(83);
  for (const row of near)
    assert.ok(rows.some((r) => r.filter((v, i) => v !== row[i]).length === 1));
  assert.ok(near.some((r) => r[0] === 5000));
  assert.ok(near.some((r) => r[2] === "éééé"));
  assert.ok(lengthEdges(4).includes("🙂🙂"));
  assert.deepEqual(lengthEdges(10000000), []);
  assert.deepEqual(inputs(p.calls), ["i64", "bool", "str"]);
});
test("small domains are exhausted even when the recording covers everything", () => {
  const info = probes([[false], [true]], { seed: 17 });
  assert.deepEqual(info.groups, { recorded: 2, fresh: 0, near: 0 });
  const mixed = probes([[2, true]], { seed: 42 }, [], [0, 3]);
  assert.equal(mixed.domain_size, 8);
  assert.equal(mixed.distinct, 8);
  assert.equal(domainSize(["i64", "i64"]), null);
  assert.equal(domainSize(["i64"]), 4294967296);
});
test("numeric flags cannot coerce empty strings, zero budgets or unbounded counts", () => {
  for (const value of [0, -1, 1.1, " ", "1e3", 1001])
    assert.throws(() => settings({ count: value }));
  for (const value of ["3..2", "3", "1..", "0..2147483648", "-0..1"])
    assert.throws(() => rangeFlag(value));
  assert.deepEqual(rangeFlag("-3..100"), [-3, 100]);
  assert.deepEqual(settings({ seed: 0, count: 1 }), { seed: 0, count: 1 });
});

test("a paired zero stays within the fresh budget and respects exclusions", () => {
  const rows = [[7, "same", 7, true]];
  const pair = [0, "same", 0, true];
  const isPair = (row) => isDeepStrictEqual(row, pair);
  const opts = { seed: 42, count: 50 };
  const plan = probes(rows, opts);
  assert.deepEqual(plan, probes(rows, opts));
  assert.deepEqual(plan.groups, { recorded: 1, fresh: 50, near: 50 });
  assert.equal(plan.distinct, 101);
  assert.ok(plan.calls.slice(1, 51).some(isPair));
  for (const row of plan.calls.slice(51))
    assert.equal(row.filter((v, i) => v !== rows[0][i]).length, 1);
  const excluded = probes(rows, opts, [], null, [pair]);
  assert.ok(!excluded.calls.some(isPair));
  const bounded = probes(rows, opts, [], [1, 100]);
  assert.ok(bounded.calls.every((r) => r[0] >= 1 && r[2] >= 1));
  const tiny = probes(rows, { seed: 42, count: 1 });
  assert.deepEqual(tiny.groups, { recorded: 1, fresh: 1, near: 1 });
  assert.ok(!tiny.calls.some(isPair));
});
