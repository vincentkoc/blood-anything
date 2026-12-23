import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { call } from "../../cli/deliver.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { save } from "../../cli/system.mjs";

const helpers = `fn positive(n:i32)->Option<i32>{ if n > 0 {Some(n)} else {None} }
fn fee(n:i32)->Result<i32,&'static str>{ if n<0 {return Err("negative");} Ok(n) }`;

for (const [body, result, answers] of [
  ["match positive(n) { Some(n)=>n, Option::None=>0 }", "i32", [0, 0, 2]],
  [
    "let value=fee(n); match value { Result::Ok(x)=>x, Err(_)=>n }",
    "i32",
    [-1, 0, 2],
  ],
  [
    'match fee(n) {Err(e)=>e,Ok(_)=>"paid"}',
    "&'static str",
    ["negative", "paid", "paid"],
  ],
  [
    "match fee(n){Ok(p)=>match positive(p){None=>None,Some(z)=>Some(z)},Err(_)=>None}",
    "Option<i32>",
    [null, null, 2],
  ],
])
  test("Rust binds only the matched variant in " + body, async (t) => {
    const { src, base, dir } = project(
      t,
      helpers + "\npub fn choose(n:i32)->" + result + "{" + body + "}",
      "match.rs",
    );
    const cases = join(base, "cases.json");
    const rows = [[-1], [0], [2]];
    save(cases, rows);
    const info = await inspectFile(src, "choose");
    assert.equal(info.decision, "automatic", info.reason);
    assert.match(info.code, /match /);
    const report = await convert([src, "choose", dir], {
      cases,
      count: 15,
      seed: 8,
    });
    assert.equal(report.status, "PASS");
    assert.deepEqual(call(dir, rows), answers);
  });

test("do not erase a guard, a constant, or a payload's scope", async (t) => {
  for (const arms of [
    "Some(x) if x>0=>x,None=>0",
    "Some(5)=>0,None=>1",
    "None=>x,Some(x)=>x",
    "Some(FEE)=>0,None=>1",
    "Some(ref y)=>0,None=>1",
    "Some(x)=>x,Some(y)=>y",
  ]) {
    const { src } = project(
      t,
      helpers + "\npub fn choose(n:i32)->i32{match positive(n){" + arms + "}}",
      "guard.rs",
    );
    const info = await inspectFile(src, "choose");
    assert.equal(info.decision, "manual", arms);
  }
});
