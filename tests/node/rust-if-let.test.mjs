import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { save } from "../../cli/system.mjs";
import { call } from "../../cli/deliver.mjs";

const prefix = `fn find(n:i32)->Option<i32>{ if n<0{return None;} Some(n) }
fn get(n:i32)->Result<i32,i32>{ find(n).ok_or(22) }
pub fn fee(n:i32)->i32 `;
for (const [body, expected] of [
  ["if let Some(n) = find(n) {n} else {0}", [0, 0, 1]],
  ["if let Err(code) = get(n) {return code;} n", [22, 0, 1]],
  ["let price=if let Ok(v)=get(n){v}else{7}; price", [7, 0, 1]],
  ["if let None = find(n) {return 18;} n", [18, 0, 1]],
])
  test("Rust conditional bindings stay scoped in " + body, async (t) => {
    const { src, dir, base } = project(
      t,
      prefix + "{" + body + "}",
      "check.rs",
    );
    const rows = [[-1], [0], [1]];
    const cases = join(base, "rows.json");
    save(cases, rows);
    const plan = await inspectFile(src, "fee");
    assert.equal(plan.decision, "automatic", plan.reason);
    const run = await convert([src, "fee", dir], { cases, count: 8, seed: 3 });
    assert.equal(run.status, "PASS");
    assert.deepEqual(call(dir, rows), expected);
  });
test("Rust patterns cannot leak into the other branch or silently drop conditions", async (t) => {
  for (const body of [
    "if let Some(x)=find(n){0}else{x}",
    "if let Some(0)=find(n){0}else{1}",
    "if let Some(mut x)=find(n){x}else{1}",
    "if let Some(x)=find(n){return x;} x",
  ]) {
    const { src } = project(t, prefix + "{" + body + "}", "check.rs");
    assert.equal((await inspectFile(src, "fee")).decision, "manual", body);
  }
});
