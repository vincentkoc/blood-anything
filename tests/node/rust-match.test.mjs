import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { approved } from "../../cli/gate.mjs";
import { save } from "../../cli/system.mjs";

for (const [signature, body, values, answers] of [
  [
    "x:i32)->i32",
    "-1 | 7 => 1, -7..=0 => 2, 1..=4 => 3, 8.. => 4, _ => 5",
    [-7, -1, 0, 4, 5, 7, 8],
    [2, 1, 2, 3, 5, 1, 4],
  ],
  [
    "x:&str)->bool",
    '"é" | "🙂" => true, _ => false',
    ["", "é", "🙂", "e"],
    [false, true, true, false],
  ],
]) {
  test("Rust match preserves first-match order for " + signature, async (t) => {
    const { src, dir, base } = project(
      t,
      "pub fn f(" + signature + " {match x {" + body + "}}",
      "classify.rs",
    );
    const cases = join(base, "calls.json");
    save(
      cases,
      values.map((x) => [x]),
    );
    const report = await convert([src, "f", dir], {
      cases,
      count: 7,
      seed: 54,
    });
    assert.equal(report.status, "PASS");
    assert.deepEqual(approved(dir).expected.slice(0, values.length), answers);
  });
}

test("exclusive ranges preserve the open upper endpoint in generated Blood", async (t) => {
  const { src } = project(
    t,
    "pub fn f(x:i32)->i32{match x {1..5=>3, _=>0}}",
    "exclusive.rs",
  );
  const plan = await inspectFile(src, "f");
  assert.match(plan.code, /a0 >= 1 && a0 < 5/);
});

test("match guards, bindings and effectful scrutinees require a hand port", async (t) => {
  for (const body of [
    "match x { n if n>1=>2,_=>0 }",
    "match x { n=>n }",
    "match g(x) { 1=>0, _=>2 }",
  ]) {
    const { src } = project(
      t,
      "pub fn f(x:i32)->i32{" + body + "}",
      "manual.rs",
    );
    assert.equal((await inspectFile(src, "f")).decision, "manual");
  }
});
