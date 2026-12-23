import { test } from "node:test";
import assert from "node:assert/strict";
import { probes } from "../../cli/probes.mjs";

const key = (row) => JSON.stringify(row);
test("supplemental probes exclude approved inputs even for the same seed", () => {
  const rows = [
    [0, true],
    [1, false],
  ];
  const settings = { seed: 42, count: 32 };
  const gate = probes(rows, settings);
  const plan = probes(rows, settings, [], null, gate.calls);
  const more = plan.calls.slice(rows.length);
  const seen = new Set(gate.calls.map(key));
  assert.equal(more.length, 64);
  assert.equal(new Set(more.map(key)).size, more.length);
  assert.ok(more.every((r) => !seen.has(key(r))));
  assert.equal(plan.distinct, gate.distinct + 64);
  assert.deepEqual(probes(rows, settings, [], null, gate.calls), plan);
  assert.throws(
    () => probes(rows, settings, [], null, [["x", false]]),
    /expected i64/,
  );
});
test("exactly the untested part of small domains remains", () => {
  const range = [-1, 1];
  const rows = [[1, false]];
  const first = probes(rows, { count: 1, seed: 5 }, [], range);
  const second = probes(rows, { count: 50, seed: 8 }, [], range, first.calls);
  assert.equal(second.distinct, 6);
  assert.equal(first.distinct + second.calls.length - 1, 6);
  const last = probes(rows, { seed: 1 }, [], range, [
    ...first.calls,
    ...second.calls,
  ]);
  assert.equal(last.distinct, last.domain_size);
  assert.deepEqual(last.groups, { recorded: 1, fresh: 0, near: 0 });
});
