import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { gate, approved } from "../../cli/gate.mjs";
import { mutate, variants, classify } from "../../cli/mutation.mjs";
import { fixture } from "./fixture.mjs";

test("operator trials ignore signatures, comments, literals and unrelated identifiers", () => {
  const code =
    'pub fn port(x: i64) -> bool {\\n // true >=\\n /* false < */ let truth = ">= true"\\n x >= 5000 && true }'.replaceAll(
      "\\n",
      "\n",
    );
  assert.deepEqual(
    [...variants(code)].map((v) => [v.line, v.from, v.to]),
    [
      [4, ">=", ">"],
      [4, "&&", "||"],
      [4, "true", "false"],
    ],
  );
  assert.equal(classify({ status: "PASS" }), "survived");
});
test("a real mutated boundary survives recorded cases and is caught by additional calls", async (t) => {
  const { dir } = await fixture(
    t,
    "export const fee=(n:number):boolean=>n>=5000;",
  );
  const pass = await gate(dir, { count: 4, seed: 8 });
  const file = join(dir, "port.blood"),
    bytes = readFileSync(file);
  const result = mutate([dir], { strict: true });
  assert.equal(result.status, "OK");
  assert.equal(result.detected, 1);
  assert.equal(result.counts.recorded, 0);
  assert.equal(result.counts.additional, 1);
  assert.deepEqual(readFileSync(file), bytes);
  assert.equal(approved(dir).report.gate_id, pass.gate_id);
});
test("a surviving equivalent edit stays visible and strict mode rejects it", async (t) => {
  const { dir } = await fixture(
    t,
    "export const fee=(n:number):boolean=>n>=5000;",
    { "int-range": "1..10" },
  );
  await gate(dir, { count: 4, seed: 8 });
  const result = mutate([dir], { strict: true });
  assert.equal(result.status, "FAIL");
  assert.equal(result.counts.survived, 1);
  assert.equal(result.conclusive, 1);
  assert.equal(approved(dir).report.status, "PASS");
});
