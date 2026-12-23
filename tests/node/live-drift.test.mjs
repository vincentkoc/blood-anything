import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { fixture } from "./fixture.mjs";
import { gate, approved } from "../../cli/gate.mjs";
import { drift } from "../../cli/drift.mjs";
import { save, readJson } from "../../cli/system.mjs";
import { summarize } from "../../cli/report.mjs";

test("a changed live answer blocks delivery even after the original is restored", async (t) => {
  const { src, dir } = await fixture(t);
  const settings = { seed: 3, count: 4 };
  const good = readFileSync(src);
  await gate(dir, settings);
  const file = join(dir, ".blood", "approval.json");
  const proof = readFileSync(file);
  assert.equal((await drift([dir])).status, "PASS");
  assert.deepEqual(readFileSync(file), proof);
  writeFileSync(src, "export const fee=(n:number):boolean=>n>0;");
  const fail = await drift([dir], { source: src });
  assert.equal(fail.status, "FAIL");
  assert.equal(fail.requires_gate, true);
  writeFileSync(src, good);
  assert.throws(() => approved(dir), /source check failed/);
  assert.equal(summarize(dir).status, "ERROR");
  const retry = await drift([dir]);
  assert.equal(retry.status, "PASS");
  assert.equal(retry.requires_gate, true);
  assert.throws(() => approved(dir), /source check failed/);
  assert.equal((await gate(dir, settings)).status, "PASS");
  const gateId = approved(dir).report.gate_id;
  save(file, { ...readJson(file), source_check: "RUNNING" });
  assert.throws(() => approved(dir), /interrupted/);
  assert.equal((await drift([dir])).gate_id, gateId);
  assert.throws(() => approved(dir), /interrupted/);
});

test("a broken live original cannot leave a passing runner behind", async (t) => {
  const { dir, src } = await fixture(t);
  const initial = readFileSync(src);
  await gate(dir, { seed: 8, count: 4 });
  writeFileSync(src, "export const fee=(n:string):boolean=>false;");
  await assert.rejects(drift([dir]), /source argument/);
  writeFileSync(src, initial);
  assert.throws(() => approved(dir), /source check/);
});
