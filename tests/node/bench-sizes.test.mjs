import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { fixture } from "./fixture.mjs";
import { bench } from "../../cli/bench.mjs";
import { gate, approved } from "../../cli/gate.mjs";
import { render } from "../../cli/main.mjs";
import { save } from "../../cli/system.mjs";

test("batch sweeps require approval and preserve checked workload order", async (t) => {
  const { dir, base } = await fixture(t);
  await assert.rejects(bench(dir, { "batch-sizes": "2,2" }), /increasing/);
  await assert.rejects(bench(dir, { "batch-sizes": "1,2" }), /gate.json/);
  const ok = await gate(dir, { seed: 9, count: 3 });
  const cases = join(base, "calls.json");
  save(cases, [[0], [1], [-1]]);
  const result = await bench(dir, { cases, "batch-sizes": "1,3,8", rounds: 2 });
  assert.equal(result.inputs, "custom");
  assert.equal(result.population, 3);
  assert.equal(result.sustained_from, null);
  assert.deepEqual(
    result.sweep.map((item) => item.calls_per_batch),
    [1, 3, 8],
  );
  assert.deepEqual(
    result.sweep.map((item) => item.repeated_positions),
    [0, 0, 5],
  );
  assert.match(render(result), /process startup/);
  assert.match(render(result), /No sustained/);
  assert.equal(approved(dir).report.gate_id, ok.gate_id);
});

test("a mismatch with an unmeasured row still cancels the entire sweep", async (t) => {
  const { base, dir } = await fixture(t);
  writeFileSync(
    join(dir, "port.blood"),
    "pub fn port(x:i64)->bool{x>=0 && x!=34121}",
  );
  await gate(dir, { seed: 4, count: 2 });
  const cases = join(base, "cases.json");
  save(cases, [[1], [2], [34121]]);
  const result = await bench(dir, { cases, "batch-sizes": "1,2", rounds: 1 });
  assert.equal(result.status, "FAIL");
  assert(!("sweep" in result));
  assert.throws(() => approved(dir), /not passed/);
});
