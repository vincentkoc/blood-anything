import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  copyFileSync,
  existsSync,
  renameSync,
  readFileSync,
  writeFileSync,
  lstatSync,
} from "node:fs";
import { fixture, project } from "./fixture.mjs";
import { prepare, record } from "../../cli/workspace.mjs";
import { convert } from "../../cli/convert.mjs";
import { root, save, digest, readJson } from "../../cli/system.mjs";
import { contract, renderContract } from "../../cli/portable.mjs";

async function recording(t) {
  const { base, dir, src } = project(t);
  const cases = join(base, "cases.json"),
    file = join(base, "private.json"),
    port = join(base, "candidate.blood");
  save(cases, [[-1], [0], [1]]);
  await prepare([src, "fee", dir], { cases });
  await record(dir);
  return { base, src, dir, file, port };
}
const correct = "pub fn port(n:i64) -> bool { n >= 0 }";

test("save before implementing Blood and replay without source or workspace", async (t) => {
  const { base, src, dir, file, port } = await recording(t);
  const saved = await contract(["save", dir, file]);
  const { sha256 } = saved;
  assert.equal(saved.scope, "recording");
  assert.equal(saved.status, "SAVED");
  assert.equal(saved.total, 3);
  assert.equal(sha256, digest(readFileSync(file)));
  assert.equal(lstatSync(file).mode & 0o077, 0);
  assert(!readFileSync(file, "utf8").includes(base));
  await assert.rejects(contract(["save", dir, file]), /EEXIST/);
  assert.equal(existsSync(join(dir, "gate.json")), false);
  renameSync(src, src + ".gone");
  renameSync(dir, dir + ".gone");
  assert.equal(
    (await contract(["inspect", file], { sha256 })).status,
    "INSPECTED",
  );
  writeFileSync(port, correct);
  const result = await contract(["check", file, port], { sha256 });
  assert.equal(result.status, "PASS");
  assert.equal(result.approval, false);
  assert.equal(result.matched, 3);
  writeFileSync(port, correct.replace(">=", ">"));
  const broken = await contract(["check", file, port], { sha256 });
  assert.equal(broken.status, "FAIL");
  assert.equal(broken.matched, 2);
  assert.deepEqual(broken.mismatch, { index: 1, group: "recorded" });
  assert(!JSON.stringify(broken).includes("expected"));
  assert(!existsSync(dir));
});

test("check the external digest before reading any candidate or compiling", async (t) => {
  const { file, dir, port } = await recording(t);
  const { sha256 } = await contract(["save", dir, file]);
  for (const flags of [{}, { sha256: "bad" }, { sha256: sha256.toUpperCase() }])
    await assert.rejects(contract(["check", file, port], flags), /--sha256/);
  await assert.rejects(contract(["save", dir, file], { sha256 }), /usage/);
  writeFileSync(file, "{");
  await assert.rejects(
    contract(["check", file, port], { sha256 }),
    /digest differs/,
  );
  await assert.rejects(
    contract(["inspect", file], { sha256 }),
    /digest differs/,
  );
});

test("a changed source, active writer or edited baseline cannot supply the contract", async (t) => {
  const { file, dir, src } = await recording(t);
  const capture = () => contract(["save", dir, file]);
  writeFileSync(join(dir, ".writer"), "busy");
  await assert.rejects(capture(), /writer/);
  renameSync(join(dir, ".writer"), join(dir, "done"));
  const original = readFileSync(src);
  writeFileSync(src, "changed");
  await assert.rejects(capture(), /source changed/);
  writeFileSync(src, original);
  const baseline = join(dir, "baseline.json");
  save(baseline, { ...readJson(baseline), recorded: 8 });
  await assert.rejects(capture(), /cases changed/);
  assert(!existsSync(file));
});

test("approved samples include every probe and keep tests, predicates and tagged Rust results", async (t) => {
  const { dir, base } = project(t);
  const fixture = (name) => join(root, "examples/rust/returns", name);
  const report = await convert([fixture("postage.rs"), "postage", dir], {
    cases: fixture("cases.json"),
    props: fixture("rules.json"),
    tests: fixture("tests.blood"),
    count: 9,
    seed: 44,
  });
  const file = join(base, "postage.json");
  const port = join(base, "postage.blood");
  const saved = await contract(["save", dir, file]);
  assert.equal(saved.scope, "gate");
  assert.equal(saved.total, 25);
  assert.equal(saved.properties, 4);
  assert.deepEqual(saved.groups, report.groups);
  assert.equal(saved.min_native_tests, 2);
  copyFileSync(join(dir, "port.blood"), port);
  const changed = join(dir, ".blood", "runner");
  writeFileSync(changed, "changed");
  await assert.rejects(
    contract(["save", dir, file + ".stale"]),
    /runner changed/,
  );
  renameSync(dir, dir + ".offline");
  const result = await contract(["check", file, port], {
    sha256: saved.sha256,
  });
  assert.equal(result.status, "PASS");
  assert.equal(result.matched, 25);
  assert.equal(result.native_test_count, 2);
  assert.equal(result.property_failure, false);
  assert(!existsSync(dir));
});

test("private contract receipts disclose the range at every replay stage", async (t) => {
  const { base, dir } = await fixture(t, undefined, { "int-range": "-1..1" });
  const path = join(base, "sample.json");
  const saved = await contract(["save", dir, path]);
  const flags = { sha256: saved.sha256 };
  for (const report of [
    saved,
    await contract(["inspect", path], flags),
    await contract(["check", path, join(dir, "port.blood")], flags),
  ]) {
    assert.deepEqual(report.int_range, [-1, 1]);
    assert.match(
      renderContract(report).split("\n")[0],
      /\[integer inputs -1\.\.1\]/,
    );
    assert.equal(report.approval, false);
  }
});
