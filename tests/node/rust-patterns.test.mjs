import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./fixture.mjs";
import { inspectFile } from "../../cli/plan.mjs";

async function inspect(t, arms) {
  const { src } = project(
    t,
    "fn lookup(n:bool)->Option<bool>{Some(n)} pub fn get(n:bool)->bool{match lookup(n){" +
      arms +
      "}}",
    "alternatives.rs",
  );
  return inspectFile(src, "get");
}
test("inspect Rust pattern nodes without losing ignored, extra or constrained payloads", async (t) => {
  const valid = await inspect(
    t,
    "Some(/* comment */ x,)=>x, Option::None => false",
  );
  assert.equal(valid.decision, "automatic", valid.reason);
  for (const bad of [
    "Some(true)=>true,None=>false",
    "Some(x,_)=>true,None=>false",
    "Some(x @ true)=>true,None=>false",
    "Some(_)=>true,None(_)=>false",
    "Some((a,b))=>true,None=>false",
    "#[cfg(test)] Some(x)=>x,None=>false",
    "Some(x) if x=>true,None=>false",
    "Result::Some(x)=>x,None=>false",
  ])
    assert.equal((await inspect(t, bad)).decision, "manual", bad);
});
