import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { bind, call } from "@vincentkoc/blood-anything";
import { fixture } from "./fixture.mjs";
import { approved, gate } from "../../cli/gate.mjs";
import { switchRoute } from "../../cli/route.mjs";

test("a running JS consumer sees shadow, enable and rollback without patching the module", async (t) => {
  const { dir, src } = await fixture(t);
  const before = readFileSync(src),
    warnings = [];
  const fee = await bind(pathToFileURL(src), "fee", dir, {
    onWarning: (code) => warnings.push(code),
  });
  assert.equal(fee(-1), false);
  await gate(dir, { seed: 3, count: 2 });
  switchRoute(dir, "shadow");
  assert.equal(fee(3), true);
  assert.deepEqual(warnings, []);
  assert.equal(fee(1.5), true);
  assert.deepEqual(warnings, ["BLOOD_SHADOW_ERROR"]);
  switchRoute(dir, "native");
  assert.equal(fee(0), true);
  assert.deepEqual(call(dir, [[0], [-2]]), [true, false]);
  assert.throws(() => fee(1.5), /signed 32-bit/);
  writeFileSync(join(dir, ".blood", "runner"), "not a binary");
  assert.throws(() => fee(10), /runner changed/);
  switchRoute(dir, "original");
  assert.equal(fee(1.5), true);
  assert.deepEqual(readFileSync(src), before);
});

test("a different file or named export cannot claim another function's gate", async (t) => {
  const { dir, src, base } = await fixture(
    t,
    "export const fee=(n:number):boolean=>n>=0;export const other=(n:number):boolean=>n<0;",
  );
  const twin = join(base, "twin.mts");
  writeFileSync(twin, readFileSync(src));
  const other = await bind(src, "other", dir);
  const wrong = await bind(twin, "fee", dir);
  await gate(dir, { seed: 2, count: 2 });
  switchRoute(dir, "native");
  assert.throws(() => other(1), /does not match/);
  assert.throws(() => wrong(1), /does not match/);
  await assert.rejects(bind(src, "unknown", dir), /missing named/);
});

test("a shadow mismatch returns the original answer and only reports a category", async (t) => {
  const { dir, src } = await fixture(t);
  writeFileSync(
    join(dir, "port.blood"),
    "pub fn port(x:i64)->bool{x>=0 && x!=34121}",
  );
  assert.equal((await gate(dir, { count: 3, seed: 2 })).status, "PASS");
  const warnings = [];
  const fee = await bind(src, "fee", dir, {
    onWarning: (...args) => warnings.push(args),
  });
  switchRoute(dir, "shadow");
  assert.equal(fee(34121), true);
  assert.deepEqual(warnings, [["BLOOD_SHADOW_MISMATCH"]]);
  assert.throws(() => approved(dir), /shadow mismatch/);
  assert.throws(() => switchRoute(dir, "native"), /shadow mismatch/);
  const receipt = JSON.parse(readFileSync(join(dir, "gate.json")));
  const incident = JSON.parse(
    readFileSync(
      join(dir, ".blood", "shadow-" + receipt.port_sha256 + ".json"),
    ),
  );
  assert.deepEqual(incident, {
    schema: 1,
    kind: "shadow_mismatch",
    gate_id: receipt.gate_id,
  });
  switchRoute(dir, "original");
  assert.equal(fee(34121), true);
  await assert.rejects(gate(dir, { seed: 71, count: 3 }), /shadow mismatch/);
  writeFileSync(join(dir, "port.blood"), "pub fn port(x:i64)->bool{x>=0}");
  assert.equal((await gate(dir, { seed: 71, count: 3 })).status, "PASS");
  switchRoute(dir, "native");
  assert.equal(fee(34121), true);
});
