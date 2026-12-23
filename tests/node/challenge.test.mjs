import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixture } from "./fixture.mjs";
import { challenge } from "../../cli/challenge.mjs";
import { load } from "../../cli/workspace.mjs";
import { gate, approved } from "../../cli/gate.mjs";
import { save } from "../../cli/system.mjs";

test("a supplemental case invalidates a sampled pass and becomes a durable regression", async (t) => {
  const { dir } = await fixture(t);
  const path = join(dir, "port.blood");
  const correct = readFileSync(path);
  writeFileSync(path, "pub fn port(x: i64) -> bool { x >= 0 && x != 34121 }");
  const pass = await gate(dir, { seed: 2, count: 3 });
  assert.equal(pass.status, "PASS");
  const record = readFileSync(join(dir, "record.json"));
  const good = await challenge(dir, [[3456]]);
  assert.equal(good.status, "PASS");
  assert.equal(approved(dir).report.gate_id, pass.gate_id);
  const result = await challenge(dir, [[34121]]);
  assert.equal(result.status, "FAIL");
  assert.equal(result.first_mismatch.group, "challenge");
  assert.throws(() => approved(dir), /not passed/);
  assert.deepEqual(load(dir).baseline.regressions, [
    { args: [34121], expected: true },
  ]);
  assert.deepEqual(readFileSync(join(dir, "record.json")), record);
  const retry = await gate(dir, { seed: 3023, count: 3 });
  assert.equal(retry.first_mismatch.group, "regression");
  writeFileSync(path, correct);
  const fixed = await gate(dir, { seed: 21, count: 3 });
  assert.equal(fixed.status, "PASS");
  save(join(dir, "challenge.json"), {
    status: "RUNNING",
    gate_id: fixed.gate_id,
  });
  assert.throws(() => approved(dir), /incomplete challenge/);
});
