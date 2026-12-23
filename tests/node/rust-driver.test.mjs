import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { scratchAsync } from "../../cli/system.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { runtimeVersion, observe } from "../../cli/observe.mjs";

async function run(code, rows) {
  return scratchAsync(async (dir) => {
    const path = join(dir, "subject.rs");
    writeFileSync(path, code);
    const { shape } = await inspectFile(path, "f");
    return observe(path, "f", rows, shape);
  });
}

test("rustc observes borrowed and owned strings, booleans, mixed integers and byte counts", async () => {
  assert.match(runtimeVersion("rust"), /^rustc \d/);
  assert.deepEqual(
    await run("pub fn f(b:bool,n:i32,x:i64)->i64{if b{x}else{n as i64}}", [
      [false, -2147483648, -1],
      [true, 42, 2147483647],
    ]),
    [-2147483648, 2147483647],
  );
  assert.deepEqual(
    await run("pub fn f(s:&str,t:String)->String{t+s}", [
      ["x🙂", "\ufeff$"],
      ['\n"\t', ""],
    ]),
    ["\ufeff$x🙂", '\n"\t'],
  );
  assert.deepEqual(
    await run("pub fn f(s:&str)->usize{s.len()}", [["a🙂"], [""]]),
    [5, 0],
  );
  assert.deepEqual(
    await run("pub fn f(s:&str)->bool{s.is_empty()}", [[""], ["b"]]),
    [true, false],
  );
});
test("Rust panics, overflow, output and premature exits invalidate observation", async () => {
  for (const [body, reason] of [
    ['panic!("stop")', /exited/],
    ['println!("noise"); x', /observation output/],
    ['eprintln!("noise"); x', /stderr/],
    ["std::process::exit(0)", /truncated/],
    ["x + 1", /overflow/],
  ]) {
    await assert.rejects(
      run("pub fn f(x:i32)->i32{" + body + "}", [[2147483647]]),
      reason,
    );
  }
  await assert.rejects(
    run("pub fn f(x:i64)->i64{x+1}", [[2147483647]]),
    /outside signed 32-bit/,
  );
});
