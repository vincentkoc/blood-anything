import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { approved } from "../../cli/gate.mjs";
import { save } from "../../cli/system.mjs";
import { join } from "node:path";

test("Rust guards, branches, locals and signed division survive native replay", async (t) => {
  const { src, dir, base } = project(
    t,
    `pub fn f(n:i32, free:bool)->i64 {
 if !free && n == 0 { return -1; }
 let x = n as i64;
 let fee = if free { 0 } else { 3 };
 if x < 0 { x / 3 + x % 3 } else if x > 10 { 7 } else { fee }
 }`,
    "fees.rs",
  );
  const cases = join(base, "cases.json");
  save(cases, [
    [-5, false],
    [0, false],
    [2, true],
    [2, false],
    [12, true],
  ]);
  const result = await convert([src, "f", dir], { cases, count: 14, seed: 7 });
  assert.equal(result.status, "PASS");
  assert.deepEqual(approved(dir).expected.slice(0, 5), [-3, -1, 0, 3, 7]);
});

test("Rust narrowing casts stay manual while mutable locals draft automatically", async (t) => {
  const { src: narrow } = project(
    t,
    "pub fn f(x:i64)->i32{x as i32}",
    "narrow.rs",
  );
  assert.equal((await inspectFile(narrow, "f")).decision, "manual");
  const { src: mutable } = project(
    t,
    "pub fn f(x:i64)->i32{let mut v = 0; v += 1; v}",
    "mutable.rs",
  );
  const plan = await inspectFile(mutable, "f");
  assert.equal(plan.decision, "automatic");
  assert.match(plan.code, /v\d+_\d+ \+= 1/);
});
