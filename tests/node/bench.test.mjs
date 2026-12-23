import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { fixture, project } from "./fixture.mjs";
import { bench } from "../../cli/bench.mjs";
import { gate, approved } from "../../cli/gate.mjs";
import { convert } from "../../cli/convert.mjs";
import { root, save } from "../../cli/system.mjs";
import { load } from "../../cli/workspace.mjs";
import { render } from "../../cli/main.mjs";

test("default bench rechecks all approved answers before returning paired timings", async (t) => {
  const { dir } = await fixture(t);
  await assert.rejects(bench(dir, { rounds: 0 }), /rounds/);
  await assert.rejects(bench(dir), /gate.json/);
  const pass = await gate(dir, { seed: 4, count: 3 });
  const report = await bench(dir, { rounds: 2 });
  assert.equal(report.gate_id, pass.gate_id);
  assert.equal(report.calls_per_batch, pass.total);
  assert.equal(report.samples_ms.original.length, 2);
  assert.equal(report.samples_ms.native.length, 2);
  assert.equal(report.concurrent_batches, 1);
  assert.ok(report.native_ms > 0 && report.original_ms > 0);
  assert.match(render(report), /process startup/);
  assert.equal(approved(dir).report.gate_id, pass.gate_id);
});

test("custom calls that expose a wrong port revoke the gate and produce no timing claim", async (t) => {
  const { dir, base } = await fixture(t);
  const cases = join(base, "extra.json");
  save(cases, [[34121]]);
  writeFileSync(
    join(dir, "port.blood"),
    "pub fn port(x:i64)->bool{x>=0 && x!=34121}",
  );
  await gate(dir, { seed: 2, count: 3 });
  const result = await bench(dir, { cases, rounds: 1 });
  assert.equal(result.status, "FAIL");
  assert.deepEqual(result.first_mismatch.args, [34121]);
  assert.ok(!("samples_ms" in result));
  assert.deepEqual(load(dir).baseline.regressions, [
    { args: [34121], expected: true },
  ]);
  assert.throws(() => approved(dir), /not passed/);
});

test("a Rust batch uses a compiled observer outside the timed region", async (t) => {
  const { dir } = project(t);
  const cases = join(root, "examples/cases.json");
  await convert([join(root, "examples/pricing.rs"), "shipping", dir], {
    cases,
    count: 2,
    seed: 1,
  });
  const report = await bench(dir, { cases, rounds: 1 });
  assert.equal(report.inputs, "custom");
  assert.equal(report.calls_per_batch, 3);
  assert.match(report.source_runtime, /rustc/);
  assert.equal(Object.hasOwn(report, "expected"), false);
});
