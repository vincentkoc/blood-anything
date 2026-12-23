import { test } from "node:test";
import assert from "node:assert/strict";
import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gate } from "../../cli/gate.mjs";
import { freeze } from "../../cli/properties.mjs";
import { project, fixture } from "./fixture.mjs";
import { summary } from "../../cli/agent/summary.mjs";
import { render } from "../../cli/main.mjs";
import { inspect } from "../../cli/agent/inspect.mjs";

test("a candidate lookup exposes shape and cycle size while excluding code, paths and raw diagnostics", async (t) => {
  const { base, src } = project(
    t,
    'import "./helper.mts";export function f(n:number):number{return n===90777?1:0}',
  );
  writeFileSync(
    join(base, "helper.mts"),
    'import "./source.mts";throw Error("never import me");',
  );
  const { rows } = await summary([base]);
  const result = await inspect([base, rows[0].id]);
  assert.equal(result.name, "f");
  const human = render(result);
  assert.match(human, /source.mts:1 f/);
  assert.match(human, /pub fn port/);
  assert.doesNotMatch(human, /undefined/);
  assert.equal(result.parameters, 1);
  assert.equal(result.decision, "automatic");
  assert.equal(result.cycle_size, 2);
  assert.match(result.signature, /pub fn port/);
  assert.ok(result.boundary_hints > 0);
  assert.ok(!JSON.stringify(result).includes("90777"));
  assert.ok(!JSON.stringify(result).includes(base));
  await assert.rejects(inspect([base, "../source.mts"]), /expected an ID/);
  renameSync(src, join(base, "moved.mts"));
  await assert.rejects(inspect([base, rows[0].id]), /unavailable/);
});

test("agent evidence is limited to live pass and fail counters", async (t) => {
  const { base, dir } = await fixture(t);
  const { rows } = await summary([base]);
  const read = () => inspect([base, rows[0].id], { workspaces: dir });
  await freeze(dir, { "private property name": "result == (a0 >= 0)" });
  const pass = await gate(dir, { count: 5, seed: 2222222 });
  const valid = await read();
  assert.equal(valid.verification.status, "PASS");
  assert.match(render(valid), /checked [0-9]+\/[0-9]+  PASS/);
  assert.equal(valid.verification.matched, pass.total);
  assert.equal(valid.verification.properties, 1);
  writeFileSync(
    join(dir, "port.blood"),
    "pub fn port(x: i64) -> bool { x > 0 }",
  );
  assert.equal((await read()).verification, undefined);
  const failed = await gate(dir, { count: 5, seed: 2222222 });
  const broken = await read();
  assert.equal(broken.stage, "repair");
  assert.equal(broken.verification.status, "FAIL");
  assert.equal(broken.verification.matched, failed.matched);
  for (const item of [broken, valid]) {
    const text = JSON.stringify(item);
    for (const secret of [
      base,
      pass.gate_id,
      "first_mismatch",
      "private property name",
      "2222222",
      "expected",
      "actual",
    ])
      assert.ok(!text.includes(secret), secret);
  }
});
