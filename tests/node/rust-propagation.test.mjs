import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { call } from "../../cli/deliver.mjs";
import { library } from "../../cli/library.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { save } from "../../cli/system.mjs";

for (const [form, code, answers] of [
  [
    "Result",
    `fn positive(n: i32) -> Result<i32, &'static str> {
   if n < 1 { return Err("nonpositive"); }
   Ok(n)
 }
 fn checked(n:i32)->Result<i32,&'static str> {
   let x = positive(n)?;
   if x > 20 { return Err("limit"); }
   Ok(x)
 }
 pub fn allowed(n:i32)->Result<bool,&'static str> { Ok(checked(n)? < 10) }`,
    [{ err: "nonpositive" }, { ok: true }, { ok: false }, { err: "limit" }],
  ],
  [
    "Option",
    `fn positive(n:i32)->Option<i32> {if n <= 0 { return None; } Some(n)}
 pub fn allowed(n:i32)->Option<bool> {let x=positive(n)?; Some(x < 10)}`,
    [null, true, false, false],
  ],
])
  test(
    form +
      " propagates early returns from nested private Rust helpers into the caller",
    async (t) => {
      const { base, dir, src } = project(t, code, "chain.rs");
      const cases = join(base, "cases.json");
      const rows = [[0], [5], [10], [21]];
      save(cases, rows);
      const plan = await inspectFile(src, "allowed");
      assert.equal(plan.decision, "automatic", plan.reason);
      assert.match(plan.code, /\?/);
      const result = await convert([src, "allowed", dir], {
        cases,
        seed: 123,
        count: 15,
      });
      assert.equal(result.status, "PASS");
      assert.deepEqual(call(dir, rows), answers);
      assert.equal(
        library(dir, join(base, "library")).consumer_matches,
        result.total,
      );
    },
  );
test("a scalar, different outcome or mismatched error never silently collapses through ?", async (t) => {
  for (const [outer, inner] of [
    ["bool", "Option<bool>"],
    ["Option<bool>", "Result<bool,bool>"],
    ["Result<bool,i32>", "Result<bool,bool>"],
    ["Option<bool>", "bool"],
  ]) {
    const { src } = project(
      t,
      "fn f(n:bool)->" +
        inner +
        "{" +
        (inner === "bool"
          ? "n"
          : inner.startsWith("Option")
            ? "Some(n)"
            : "Ok(n)") +
        "} pub fn caller(n:bool)->" +
        outer +
        "{ let ok=f(n)?; ok }",
      "different.rs",
    );
    const info = await inspectFile(src, "caller");
    assert.equal(info.decision, "manual");
    assert.match(info.reason, /matching Option or Result/);
  }
});
