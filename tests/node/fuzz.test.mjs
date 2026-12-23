import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fixture } from "./fixture.mjs";
import { fuzz } from "../../cli/challenge.mjs";
import { probes } from "../../cli/probes.mjs";
import { gate, approved } from "../../cli/gate.mjs";
import { render } from "../../cli/main.mjs";
import { summarize } from "../../cli/report.mjs";
import { load } from "../../cli/workspace.mjs";
import { readJson } from "../../cli/system.mjs";

test("fuzz repeats the gate then adds distinct probes without replacing its sample", async (t) => {
  const { dir } = await fixture(t);
  const gateResult = await gate(dir, { count: 4, seed: 11 });
  const sample = readFileSync(join(dir, ".blood", "probes.json"));
  assert.throws(() => fuzz([dir], { count: "0" }), /--count/);
  const result = await fuzz([dir], { seed: 11, count: 7 });
  assert.equal(result.status, "PASS");
  assert.equal(result.gate_id, gateResult.gate_id);
  assert.equal(result.added, 14);
  assert.equal(result.total, gateResult.total + 14);
  assert.equal(result.groups.replayed, 8);
  assert.equal(result.distinct, gateResult.distinct + 14);
  assert.match(render(result), /14 additional/);
  assert.deepEqual(readFileSync(join(dir, ".blood", "probes.json")), sample);
  assert.equal(approved(dir).report.gate_id, gateResult.gate_id);
  assert.equal(summarize(dir).total, gateResult.total);
  const repeated = await fuzz([dir], { seed: 11, count: 7 });
  assert.equal(repeated.inputs_sha256, result.inputs_sha256);
});

test("a fully covered boolean domain has no additional trials", async (t) => {
  const { dir } = await fixture(t, "export const fee=(n:boolean):boolean=>!n;");
  const old = await gate(dir, { count: 2, seed: 7 });
  const result = await fuzz([dir], { count: 25, seed: 1 });
  assert.equal(result.status, "EXHAUSTED");
  assert.equal(result.added, 0);
  assert.match(render(result), /already covers all 2/);
  assert.equal(approved(dir).report.gate_id, old.gate_id);
  assert(!existsSync(join(dir, "challenge.json")));
});

test("a fault found only by fuzzing blocks delivery and survives another seed", async (t) => {
  const { dir } = await fixture(t);
  const build = { seed: 3, count: 3 };
  const extra = { seed: 17, count: 8 };
  await gate(dir, build);
  const { target, calls } = approved(dir);
  const [key] = probes(target.rows, extra, [], null, calls).calls.at(-1);
  const path = join(dir, "port.blood");
  const good = readFileSync(path);
  writeFileSync(
    path,
    "pub fn port(x:i64)->bool{ if x == " + key + " { x < 0 } else { x >= 0 } }",
  );
  assert.equal((await gate(dir, build)).status, "PASS");
  const failed = await fuzz([dir], extra);
  assert.equal(failed.status, "FAIL");
  assert.deepEqual(failed.first_mismatch.args, [key]);
  assert.equal(failed.mode, "fuzz");
  assert.equal(summarize(dir).status, "FAIL");
  assert.throws(() => approved(dir), /not passed/);
  assert.equal(readJson(join(dir, "gate.json")).seed, extra.seed);
  assert.deepEqual(load(dir).baseline.regressions, [
    { args: [key], expected: key >= 0 },
  ]);
  assert.equal((await gate(dir, { ...build, seed: 999 })).status, "FAIL");
  writeFileSync(path, good);
  assert.equal((await gate(dir, build)).status, "PASS");
});
