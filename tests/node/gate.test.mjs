import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { gate, approved, stable } from "../../cli/gate.mjs";
import { readJson, run, save } from "../../cli/system.mjs";
import { summarize } from "../../cli/report.mjs";
import { fixture, project } from "./fixture.mjs";
import { prepare, record } from "../../cli/workspace.mjs";

test("a real approval binds every file including the exact held-out calls", async (t) => {
  const { dir } = await fixture(t);
  const report = await gate(dir, { seed: 42, count: 5 });
  assert.equal(report.status, "PASS");
  assert.equal(report.total, report.groups.recorded + 10);
  assert.equal(report.matched, report.total);
  assert.equal(
    readJson(join(dir, "gate.json")).compiler,
    run("blood", ["--version"]).toString().trim(),
  );
  assert.equal(approved(dir).report.gate_id, report.gate_id);
  for (const file of [
    ".writer",
    "gate.json",
    "port.blood",
    ".blood/runner",
    ".blood/approval.json",
    ".blood/probes.json",
    "port_tests.blood",
  ]) {
    const path = join(dir, file);
    if ([".writer", "port_tests.blood"].includes(file)) {
      writeFileSync(path, "// changed");
      assert.throws(() => approved(dir));
      rmSync(path);
    } else {
      const data = readFileSync(path);
      writeFileSync(
        path,
        file === "gate.json"
          ? JSON.stringify({ ...report, matched: 0 })
          : "changed",
      );
      assert.throws(() => approved(dir));
      writeFileSync(path, data);
    }
  }
  assert.equal(approved(dir).calls.length, report.total);
  await assert.rejects(gate(dir, { count: 0 }), /--count/);
  assert.equal(readJson(join(dir, "gate.json")).status, "ERROR");
  assert.throws(() => approved(dir), /not passed/);
  save(join(dir, "gate.json"), { status: "RUNNING" });
  assert.throws(() => approved(dir), /not passed/);
});

test("a port passing the recording still fails exactly at a held-out boundary", async (t) => {
  const { dir } = await fixture(
    t,
    "export const fee=(n:number):boolean=>n>=5000;",
  );
  const path = join(dir, "port.blood");
  const right = readFileSync(path, "utf8");
  writeFileSync(path, "pub fn port(x: i64) -> bool { x > 5000 }\n");
  const opts = { seed: 9, count: 8 };
  const report = await gate(dir, opts);
  assert.equal(report.status, "FAIL");
  assert.deepEqual(report.first_mismatch.args, [5000]);
  assert.equal(report.matched_by_group.recorded, report.groups.recorded);
  assert.throws(() => approved(dir), /not passed/);
  writeFileSync(path, right);
  const pass = await gate(dir, opts);
  assert.equal(pass.status, "PASS");
  assert.equal(pass.probes_sha256, report.probes_sha256);
  writeFileSync(path, "TODO_PORT");
  await assert.rejects(gate(dir, opts), /implement/);
  writeFileSync(path, right);
  assert.throws(() => approved(dir), /not passed/);
});

test("stateful original fails before a comparison can pass", async (t) => {
  const { src, dir } = project(
    t,
    "let i=0; export function fee(n:number):boolean{ return ++i===1 }",
  );
  await prepare([src, "fee", dir]);
  await record(dir);
  await assert.rejects(gate(dir, { count: 3 }), /order-dependent/);
  assert.throws(
    () => stable(() => [true, false, false], [[1]], [true], "native port"),
    /native port is order-dependent/,
  );
});

test("a generated input that throws in the original appears in the error", async (t) => {
  const { base, src, dir } = project(
    t,
    'export function fee(s: string): string { if (s.length > 40) throw new Error("too long"); return s; }',
  );
  const cases = join(base, "cases.json");
  save(cases, [["ab"], ["abc"]]);
  await prepare([src, "fee", dir], { cases });
  await record(dir);
  await assert.rejects(
    gate(dir, { seed: 42 }),
    /original failed at case .* with input \["[^"]+"\]: too long/,
  );
  assert.equal(readJson(join(dir, "gate.json")).status, "ERROR");
});

test("a native trap fails the comparison with its input and the completed counts", async (t) => {
  const { base, src, dir } = project(
    t,
    "export const fee = (s: string): boolean => s.length < 3;",
  );
  const cases = join(base, "cases.json");
  save(cases, [["ab"], ["abc"], ["a"], ["abcd"]]);
  await prepare([src, "fee", dir], { cases });
  await record(dir);
  writeFileSync(
    join(dir, "port.blood"),
    [
      "pub fn port(a0: str) -> bool {",
      "    assert a0.len() < 5",
      "    a0.len() < 3",
      "}",
    ].join("\n"),
  );
  const report = await gate(dir, { seed: 42 });
  assert.equal(report.status, "FAIL");
  assert.deepEqual(report.first_trap.args, ["a🙂"]);
  assert.match(
    report.first_trap.trap,
    /^blood trap: assertion_failed .*main\.blood:\d+$/,
  );
  assert.equal(report.matched_by_group.recorded, 4);
  assert.equal(report.matched, report.total - 1);
  assert.ok(report.unrun > 0);
  assert.equal(report.repeatable, null);
  assert.equal(summarize(dir).status, "FAIL");
  assert.throws(() => approved(dir), /not passed/);
});

test("a port that accepts an empty run fails on a fresh pair of zeros", async (t) => {
  const { base, src, dir } = project(
    t,
    "def complete(planned: int, calls: int, skipped: int, failed: int) -> bool:\n    return planned > 0 and calls == planned and skipped == 0 and failed == 0\n",
    "verdict.py",
  );
  const cases = join(base, "cases.json");
  save(cases, [
    [1, 1, 0, 0],
    [4, 3, 0, 0],
    [4, 4, 0, 0],
  ]);
  await prepare([src, "complete", dir], { cases, draft: true });
  await record(dir);
  const path = join(dir, "port.blood");
  const right = readFileSync(path, "utf8");
  const opts = { seed: 42, count: 50 };
  assert.equal((await gate(dir, opts)).status, "PASS");
  writeFileSync(path, right.replace("> 0", ">= 0"));
  const report = await gate(dir, opts);
  assert.equal(report.status, "FAIL");
  assert.equal(report.matched, 102);
  assert.equal(report.first_mismatch.group, "fresh");
  assert.deepEqual(report.first_mismatch.args, [0, 0, 0, 0]);
  assert.throws(() => approved(dir), /not passed/);
});
