import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { fixture, project } from "./fixture.mjs";
import { drift } from "../../cli/drift.mjs";
import { render } from "../../cli/main.mjs";
import { gate, approved } from "../../cli/gate.mjs";
import { prepare, record } from "../../cli/workspace.mjs";
import { readJson, save } from "../../cli/system.mjs";

test("an alternate source can agree without replacing the baseline or its approved runner", async (t) => {
  const { src, dir, base } = await fixture(t);
  const report = await gate(dir, { seed: 2, count: 10 });
  assert.equal(report.status, "PASS");
  const baseline = readFileSync(join(dir, "baseline.json"));
  const other = join(base, "other.mts");
  writeFileSync(
    other,
    "export function fee(n:number):boolean {return n > -1;}",
  );
  const match = await drift([dir], { source: other });
  assert.equal(match.status, "PASS");
  assert.equal(match.total, report.total);
  assert.deepEqual(match.changes, ["path", "source"]);
  assert.match(render(match), /No port was approved/);
  assert.equal(approved(dir).report.gate_id, report.gate_id);
  const key = approved(dir).calls.at(-1)[0];
  writeFileSync(
    other,
    "export function fee(n:number):boolean {return n === " +
      key +
      " ? n < 0 : n >= 0;}",
  );
  unlinkSync(src);
  unlinkSync(join(dir, ".blood", "runner"));
  const changed = await drift([dir], { source: other });
  assert.equal(changed.status, "FAIL");
  assert.deepEqual(changed.first_mismatch.args, [key]);
  assert.equal(changed.first_mismatch.group, "near");
  assert.deepEqual(readFileSync(join(dir, "baseline.json")), baseline);
  assert.deepEqual(readJson(join(dir, "gate.json")), report);
  assert.throws(() => approved(dir));
  const probes = join(dir, ".blood", "probes.json");
  const forged = readJson(probes);
  forged.expected[forged.expected.length - 1] = !forged.expected.at(-1);
  save(probes, forged);
  await assert.rejects(drift([dir], { source: other }), /approved probes/);
});

test("a changed helper is visible even before the first gate", async (t) => {
  const { dir, src, base } = project(
    t,
    "import {low} from './limit.mts';export function fee(n:number):boolean{return n>=low}",
  );
  const path = join(base, "limit.mts");
  writeFileSync(path, "export const low=0;");
  await prepare([src, "fee", dir]);
  await record(dir);
  const files = readdirSync(dir);
  const prior = await drift([dir]);
  assert.equal(prior.status, "PASS");
  assert.deepEqual(prior.changes, []);
  assert.equal(prior.gate_id, null);
  writeFileSync(path, "export const low=1;");
  const result = await drift([dir]);
  assert.deepEqual(result.changes, ["dependencies"]);
  assert.equal(result.status, "FAIL");
  assert.deepEqual(result.first_mismatch.args, [0]);
  assert.deepEqual(readdirSync(dir), files);
  assert.equal(existsSync(join(dir, "gate.json")), false);
});

test("reject incomplete evidence and incompatible or unstable originals", async (t) => {
  const { src, dir, base } = await fixture(t);
  const path = join(dir, ".writer");
  writeFileSync(path, "busy");
  await assert.rejects(drift([dir]), /writer/);
  unlinkSync(path);
  const other = join(base, "copy.mjs");
  writeFileSync(other, "export const fee=n=>n>=0;");
  await assert.rejects(drift([dir], { source: other }), /language/);
  writeFileSync(src, "export const fee=(n:string):boolean=>true;");
  await assert.rejects(drift([dir]), /signature differs/);
  writeFileSync(src, "let i=0;export const fee=(n:number):boolean=>i++===0;");
  await assert.rejects(drift([dir]), /order-dependent|non-repeatable/);
  save(join(dir, "gate.json"), { status: "RUNNING" });
  await assert.rejects(drift([dir]), /incomplete gate/);
});
