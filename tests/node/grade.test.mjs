import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { exercise } from "../../cli/agent/exercises.mjs";
import { convert } from "../../cli/convert.mjs";
import { approved, gate } from "../../cli/gate.mjs";
import { switchRoute } from "../../cli/route.mjs";
import { root } from "../../cli/system.mjs";

test("a grading run recompiles the actual solution and checks supplemental Unicode cases", async (t) => {
  const { dir } = project(t);
  await exercise(["start", "unicode", dir]);
  const work = join(dir, "port");
  const check = () => exercise(["grade", "unicode", dir]);
  const pass = await convert([join(dir, "label.mts"), "accepts", work], {
    cases: join(dir, "cases.json"),
    seed: 31,
    count: 50,
  });
  assert.equal(pass.status, "PASS");
  const result = await check();
  assert.equal(result.status, "PASS");
  assert.equal(result.additional.matched, 10);
  assert.ok(result.rebuild.total > pass.total);
  assert.equal(approved(work).report.gate_id, pass.gate_id);
  switchRoute(work, "native");
  await assert.rejects(check(), /caller routing/);
  switchRoute(work, "original");
  const path = join(work, "port.blood");
  const code = readFileSync(path, "utf8");
  const bad = code.replace(
    /pub fn port\((\w+): str\) -> bool \{/,
    '$&\n    if $1 == "edge-case-🚲" { return false }',
  );
  assert.notEqual(code, bad);
  writeFileSync(path, bad);
  await assert.rejects(check(), /changed/);
  assert.equal((await gate(work, { seed: 31, count: 50 })).status, "PASS");
  const failed = await check();
  assert.equal(failed.status, "FAIL");
  assert.equal(failed.rebuild.status, "PASS");
  assert.equal(failed.additional.matched, 9);
  assert.deepEqual(failed.first_mismatch.args, ["edge-case-🚲"]);
  writeFileSync(join(dir, "cases.json"), "[]");
  await assert.rejects(check(), /input changed/);
});

test("repair requires the original regression and properties", async (t) => {
  const { dir } = project(t);
  await exercise(["start", "repair", dir]);
  const work = join(dir, "port");
  await assert.rejects(exercise(["grade", "repair", dir]), /not passed/);
  writeFileSync(
    join(work, "port.blood"),
    readFileSync(join(root, "examples/shipping.blood")),
  );
  for (const seed of [42, 37])
    assert.equal((await gate(work, { seed })).status, "PASS");
  const result = await exercise(["grade", "repair", dir]);
  assert.equal(result.status, "PASS");
  assert.equal(result.rebuild.properties, 2);
  assert.equal(result.additional.matched, 7);
});

test("Rust task retains native assertions and properties through a clean rebuild", async (t) => {
  const { dir } = project(t);
  await exercise(["start", "rust", dir]);
  const work = join(dir, "port");
  await convert([join(dir, "quote.rs"), "quote", work], {
    cases: join(dir, "cases.json"),
    props: join(dir, "properties.json"),
    tests: join(dir, "tests.blood"),
    seed: 123,
  });
  const result = await exercise(["grade", "rust", dir]);
  assert.equal(result.status, "PASS");
  assert.equal(result.rebuild.native_tests, 2);
  assert.equal(result.rebuild.properties, 3);
  assert.equal(result.additional.matched, 8);
});
