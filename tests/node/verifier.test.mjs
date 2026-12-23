import { test } from "node:test";
import assert from "node:assert/strict";
import { engineId, verifier, currentVerifier } from "../../cli/verifier.mjs";
import { root } from "../../cli/system.mjs";
import { fixture } from "./fixture.mjs";
import { gate } from "../../cli/gate.mjs";

test("verifier identity uses named contents and runtime, independent of location and file order", () => {
  const a = "1".repeat(64),
    b = "2".repeat(64);
  assert.equal(engineId({ a, b }, "node"), engineId({ b, a }, "node"));
  assert.notEqual(engineId({ a, b }, "node"), engineId({ a: b, b }, "node"));
  assert.notEqual(engineId({ a, b }, "node"), engineId({ a, b }, "other"));
  assert.equal(JSON.stringify(verifier()).includes(root), false);
  assert.throws(() => currentVerifier({}), /verifier changed/);
  assert.throws(() => currentVerifier({ verifier_id: a }), /verifier changed/);
});
test("a native verdict carries the running verifier", async (t) => {
  const { dir } = await fixture(t);
  const pass = await gate(dir, { count: 2 });
  assert.equal(pass.verifier_id, verifier().verifier_id);
  currentVerifier(pass);
});
