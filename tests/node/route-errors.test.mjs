import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { bind } from "@vincentkoc/blood-anything";
import { convert } from "../../cli/convert.mjs";
import { approved } from "../../cli/gate.mjs";
import { switchRoute } from "../../cli/route.mjs";
import { project } from "./fixture.mjs";

async function port(t, body, impl) {
  const { dir, src, base } = project(
    t,
    "export function fee(x:number):boolean{" + body + "}",
    "fee.mts",
  );
  const port = join(base, "impl.blood");
  writeFileSync(port, "pub fn port(x:i64)->bool{" + impl + "}");
  assert.equal(
    (await convert([src, "fee", dir], { port, seed: 2, count: 3 })).status,
    "PASS",
  );
  const warnings = [];
  const fee = await bind(src, "fee", dir, {
    onWarning: (code) => warnings.push(code),
  });
  switchRoute(dir, "shadow");
  return { dir, fee, warnings };
}

test("an in-domain original exception propagates and prevents promotion", async (t) => {
  const { dir, fee, warnings } = await port(
    t,
    'if(Math.abs(x)===34121) throw new RangeError("original failure");return x>=0;',
    "x>=0",
  );
  assert.throws(() => fee(34121), {
    name: "RangeError",
    message: "original failure",
  });
  assert.deepEqual(warnings, ["BLOOD_SHADOW_ERROR"]);
  assert.throws(() => approved(dir), /shadow mismatch/);
});

test("a native failure in shadow returns the original answer and blocks cutover", async (t) => {
  const { dir, fee, warnings } = await port(
    t,
    "return x>=0;",
    "if x == 34121 { x / (x-34121) > 0 } else { x>=0 }",
  );
  assert.equal(fee(1.5), true);
  assert.ok(approved(dir));
  assert.equal(fee(34121), true);
  assert.deepEqual(warnings, ["BLOOD_SHADOW_ERROR", "BLOOD_SHADOW_ERROR"]);
  assert.throws(() => switchRoute(dir, "native"), /shadow mismatch/);
  switchRoute(dir, "original");
  assert.equal(fee(34121), true);
});
