import { test } from "node:test";
import assert from "node:assert/strict";
import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { summary } from "../../cli/agent/summary.mjs";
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
