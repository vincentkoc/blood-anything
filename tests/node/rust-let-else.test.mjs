import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { call } from "../../cli/deliver.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { runtimeVersion } from "../../cli/observe.mjs";
import { compileAndRun } from "../../cli/gate.mjs";
import { existsSync } from "node:fs";
import { save } from "../../cli/system.mjs";
const start = `fn find(n:i32)->Option<i32>{ if n < 0 {return None;} Some(n) }
fn get(n:i32)->Result<i32, i32>{ find(n).ok_or(12) }
pub fn fee(n:i32)->i32 `;
for (const [body, expected] of [
  ["let Some(n)=find(n) else {return n;}; n", [-1, 0, 1]],
  ["let Ok(price)=get(n) else {return 13;}; price", [13, 0, 1]],
  ["let Err(code)=get(n) else {return n;}; code", [12, 0, 1]],
])
  test(
    "Rust diverging alternative keeps the outer environment for " + body,
    async (t) => {
      const { src, base, dir } = project(
        t,
        start + "{" + body + "}",
        "guard.rs",
      );
      const rows = [[-1], [0], [1]];
      const cases = join(base, "rows.json");
      save(cases, rows);
      const info = await inspectFile(src, "fee");
      assert.equal(info.decision, "automatic", info.reason);
      if (/^rustc 1\.6[34]\./.test(runtimeVersion("rust"))) {
        await assert.rejects(
          convert([src, "fee", dir], { cases }),
          /requires rustc 1\.65/,
        );
        assert.equal(existsSync(join(dir, "record.json")), false);
        assert.equal(existsSync(join(dir, "gate.json")), false);
        // Still exercise the generated code against the literal fixture on old hosts.
        const native = compileAndRun(
          { ...info.shape, code: info.code, tests: null },
          rows,
          false,
        );
        assert.deepEqual(native.actual, expected);
        return;
      }
      const run = await convert([src, "fee", dir], {
        cases,
        seed: 5,
        count: 10,
      });
      assert.equal(run.status, "PASS");
      assert.deepEqual(call(dir, rows), expected);
    },
  );
test("reject a non-returning else body or a variable unavailable on the failure path", async (t) => {
  for (const body of [
    "let Some(v)=find(n) else {return v;}; v",
    "let Some(v)=find(n) else {4}; v",
    "let Some(3)=find(n) else {return 0;}; n",
  ]) {
    const { src } = project(t, start + "{" + body + "}", "guard.rs");
    assert.equal((await inspectFile(src, "fee")).decision, "manual");
  }
});
