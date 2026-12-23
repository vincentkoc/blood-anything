import { test } from "node:test";
import assert from "node:assert/strict";
import { engineId, verifier, currentVerifier } from "../../cli/verifier.mjs";
import { digest, root } from "../../cli/system.mjs";
import { bindingFiles } from "../../cli/deliver.mjs";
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
test("the verifier fingerprints both actual exported client modules", () => {
  const files = bindingFiles({ schema: 2 });
  const contents = {
    "blood_anything/binding.mjs": digest(files["index.mjs"]),
    "cli/outcomes.mjs": digest(files["outcomes.mjs"]),
  };
  assert.equal(verifier().client_sha256, engineId(contents, "standalone"));
  for (const key of Object.keys(contents))
    assert.notEqual(
      verifier().client_sha256,
      engineId({ ...contents, [key]: digest("edited") }, "standalone"),
    );
});

test("a native verdict carries the running verifier", async (t) => {
  const { dir } = await fixture(t);
  const pass = await gate(dir, { count: 2 });
  assert.equal(pass.verifier_id, verifier().verifier_id);
  currentVerifier(pass);
});
