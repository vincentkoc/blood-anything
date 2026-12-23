import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, symlinkSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { fixture, project } from "./fixture.mjs";
import { switchRoute, route, routeStatus } from "../../cli/route.mjs";
import { confidence } from "../../cli/confidence.mjs";
import { brief } from "../../cli/status.mjs";
import { render } from "../../cli/main.mjs";
import { gate } from "../../cli/gate.mjs";
import { convert } from "../../cli/convert.mjs";

test("a JS route follows one approval, including when a new gate also passes", async (t) => {
  const { dir, src } = await fixture(t);
  assert.deepEqual(route(dir), { mode: "original" });
  assert.throws(() => switchRoute(dir, "native"));
  const pass = await gate(dir, { seed: 11, count: 2 });
  assert.equal(switchRoute(dir, "shadow").gate_id, pass.gate_id);
  assert.equal(routeStatus(dir).mode, "shadow");
  assert.equal(switchRoute(dir, "native").gate_id, pass.gate_id);
  assert.equal(routeStatus(dir).status, "OK");
  const newer = await gate(dir, { seed: 12, count: 2 });
  assert.notEqual(pass.gate_id, newer.gate_id);
  assert.equal(routeStatus(dir).status, "ERROR");
  const check = confidence(dir);
  assert.equal(check.gate.gate_id, newer.gate_id);
  assert.equal(check.routing.gate_id, pass.gate_id);
  assert.equal(brief(dir).routing.status, "ERROR");
  assert.match(render(check), /route is stale/);
  assert.equal(switchRoute(dir, "native").gate_id, newer.gate_id);
  writeFileSync(src, "// changed");
  assert.throws(() => switchRoute(dir, "shadow"), /source changed/);
  assert.equal(switchRoute(dir, "original").mode, "original");
  assert.deepEqual(route(dir), { mode: "original" });
  assert.equal(switchRoute(dir, "original").mode, "original");
});

test("the JS route never takes over a different source driver", async (t) => {
  const { dir, src } = project(t, "def fee(n:int)->int: return n", "fees.py");
  await convert([src, "fee", dir], { seed: 42, count: 3 });
  for (const mode of ["native", "shadow", "original"])
    assert.throws(() => switchRoute(dir, mode), /JavaScript/);
});

test("corrupt routes and redirected state fail closed while rollback removes an invalid marker", async (t) => {
  const { base, dir } = await fixture(t);
  const state = join(dir, ".blood");
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, "js-route.json"), '{"mode":"native"}');
  assert.throws(() => route(dir), /invalid JavaScript route/);
  assert.equal(routeStatus(dir).status, "ERROR");
  assert.equal(switchRoute(dir, "original").mode, "original");
  renameSync(state, join(base, "other"));
  symlinkSync(join(base, "other"), state);
  assert.throws(() => route(dir), /runner directory/);
  assert.throws(() => switchRoute(dir, "original"), /runner directory/);
});
