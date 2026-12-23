import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, rmSync } from "node:fs";
import { fixture } from "./fixture.mjs";
import { load } from "../../cli/workspace.mjs";
import { gate, approved } from "../../cli/gate.mjs";
import { freeze } from "../../cli/properties.mjs";

test("the strongest passing budget survives later failures and added properties", async (t) => {
  const { dir } = await fixture(t);
  const file = join(dir, "port_tests.blood");
  const first = 'namespace replay\ntest "zero" { assert port(0) }\n';
  writeFileSync(file, first + 'test "pos" { assert port(1) }\n');
  const pass = await gate(dir, { count: 51, seed: 8 });
  assert.equal(pass.native_test_count, 2);
  assert.equal(approved(dir).report.gate_id, pass.gate_id);
  assert.equal(load(dir).baseline.min_count, 51);
  assert.equal(
    (await freeze(dir, { known: "result == (a0 >= 0)" })).status,
    "FROZEN",
  );
  await assert.rejects(gate(dir, { count: 50 }), /at least 51/);
  await assert.rejects(gate(dir, { count: 1 }), /at least 51/);
  writeFileSync(file, first);
  await assert.rejects(gate(dir), /at least 2 native tests/);
  rmSync(file);
  await assert.rejects(gate(dir), /required native tests/);
  assert.throws(() => approved(dir));
});
