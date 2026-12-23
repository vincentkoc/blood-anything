import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { root, readJson } from "../../cli/system.mjs";
import { convert } from "../../cli/convert.mjs";
import { call } from "../../cli/deliver.mjs";
import { gate, approved } from "../../cli/gate.mjs";
import { freeze } from "../../cli/properties.mjs";
import { shrink } from "../../cli/shrink.mjs";

const path = (name) => join(root, "examples/rust/returns", name);
test("a typed Rust postage quote carries two failure reasons through native assertions and predicates", async (t) => {
  const { dir } = project(t);
  const pass = await convert([path("postage.rs"), "postage", dir], {
    cases: path("cases.json"),
    props: path("rules.json"),
    tests: path("tests.blood"),
    count: 50,
    seed: 66,
  });
  assert.equal(pass.status, "PASS");
  assert.equal(pass.native_test_count, 2);
  assert.equal(pass.properties.length, 4);
  assert.equal(pass.matched, 107);
  assert.deepEqual(call(dir, readJson(path("cases.json"))), [
    { err: "nonpositive" },
    { err: "nonpositive" },
    { ok: 300 },
    { ok: 800 },
    { ok: 850 },
    { ok: 3250 },
    { err: "too heavy" },
  ]);
});
test("an incorrect error reason fails the gate and property and reproduces on a smaller input", async (t) => {
  const { dir } = project(t);
  const options = { cases: path("cases.json"), count: 5, seed: 16 };
  await convert([path("postage.rs"), "postage", dir], options);
  await freeze(dir, readJson(path("rules.json")));
  const file = join(dir, "port.blood");
  const before = readFileSync(file, "utf8");
  writeFileSync(file, before.replace("nonpositive", "too heavy"));
  const failed = await gate(dir, options);
  assert.equal(failed.status, "FAIL");
  assert.deepEqual(failed.first_mismatch.expected, { err: "nonpositive" });
  assert.deepEqual(failed.first_mismatch.actual, { err: "too heavy" });
  assert.equal(failed.first_violation.side, "port");
  assert.throws(() => approved(dir), /not passed/);
  const minimal = await shrink([dir]);
  assert.deepEqual(minimal.best.args, [0, false]);
  writeFileSync(file, before);
  assert.equal((await gate(dir, options)).status, "PASS");
});
