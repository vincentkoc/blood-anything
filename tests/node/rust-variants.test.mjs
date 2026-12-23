import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { approved } from "../../cli/gate.mjs";
import { save } from "../../cli/system.mjs";

for (const [code, rows, expected] of [
  [
    "pub fn f(x:i32)->Option<i32>{if x<0{return None;} Option::Some(x/2)}",
    [[-5], [0], [7]],
    [null, 0, 3],
  ],
  [
    `pub fn f(s:&str)->Result<&str, &'static str>{ if s.is_empty() { Err("empty") } else { Result::Ok(s) } }`,
    [[""], ["hello"], ["🙂"]],
    [{ err: "empty" }, { ok: "hello" }, { ok: "🙂" }],
  ],
  [
    "fn fee(x:i32)->Result<i32,i32>{match x {1..=3=>Ok(x),_=>Err(0)}} pub fn f(x:i32)->Result<i32,i32>{fee(x)}",
    [[0], [1], [3], [4]],
    [{ err: 0 }, { ok: 1 }, { ok: 3 }, { err: 0 }],
  ],
]) {
  test(
    "typed Rust constructors compile and agree for " + code.slice(0, 29),
    async (t) => {
      const { src, base, dir } = project(t, code, "source.rs");
      const cases = join(base, "calls.json");
      save(cases, rows);
      const plan = await inspectFile(src, "f");
      assert.equal(plan.decision, "automatic", plan.reason);
      const pass = await convert([src, "f", dir], {
        cases,
        count: 5,
        seed: 33,
      });
      assert.equal(pass.status, "PASS");
      assert.deepEqual(approved(dir).expected.slice(0, rows.length), expected);
    },
  );
}
test("wrong constructor shapes and untyped variants remain manual", async (t) => {
  for (const body of [
    "Some(false)",
    "Result::Ok(x)",
    "Some(x,x)",
    "let y = Some(x); y",
  ]) {
    const { src } = project(
      t,
      "pub fn f(x:i32)->Option<i32>{" + body + "}",
      "subject.rs",
    );
    assert.equal((await inspectFile(src, "f")).decision, "manual", body);
  }
});
