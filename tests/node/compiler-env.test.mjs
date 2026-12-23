import { test } from "node:test";
import assert from "node:assert/strict";
import { compilerEnv } from "../../cli/toolchain/environment.mjs";
import { verifier } from "../../cli/verifier.mjs";

test("the generic target is limited to Linux x86-64 without an explicit CPU", () => {
  const env = Object.freeze({ LANG: "C" });
  assert.deepEqual(compilerEnv(env, "linux", "x64"), {
    ...env,
    BLOOD_CPU: "generic",
  });
  assert.equal(compilerEnv(env, "linux", "arm64"), env);
  assert.equal(compilerEnv(env, "darwin", "arm64"), env);
  assert.equal(compilerEnv(env, "win32", "x64"), env);
  const override = { ...env, BLOOD_CPU: "custom" };
  assert.equal(compilerEnv(override, "linux", "x64"), override);
});
test("switching compiler CPU profiles changes the verifier without publishing custom values", () => {
  const before = process.env.BLOOD_CPU;
  try {
    const v = verifier();
    process.env.BLOOD_CPU = "alternate-cpu-fixture";
    const changed = verifier();
    assert.notEqual(changed.verifier_id, v.verifier_id);
    assert.ok(!JSON.stringify(changed).includes("alternate-cpu-fixture"));
  } finally {
    if (before === undefined) delete process.env.BLOOD_CPU;
    else process.env.BLOOD_CPU = before;
  }
});
