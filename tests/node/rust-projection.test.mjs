import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { call } from "../../cli/deliver.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { save } from "../../cli/system.mjs";

const helpers = `fn find(n:i32)->Option<i32>{ if n<0 {return None;} Some(n) }
fn checked(n:i32)->Result<i32,&'static str>{let v=find(n).ok_or("missing")?; Ok(v)}`;

for (const [result, expr, values] of [
  [
    "Result<i32,&'static str>",
    'find(n).ok_or("missing")',
    [{ err: "missing" }, { ok: 0 }, { ok: 4 }],
  ],
  ["Option<i32>", "checked(n).ok()", [null, 0, 4]],
  ["Option<&'static str>", "checked(n).err()", ["missing", null, null]],
  ["bool", "checked(n).ok().is_some()", [false, true, true]],
])
  test(
    "Rust retains the correct payload when projecting " + expr,
    async (t) => {
      const { src, base, dir } = project(
        t,
        helpers + "\npub fn value(n:i32)->" + result + " {" + expr + "}",
        "projection.rs",
      );
      const rows = [[-1], [0], [4]];
      const cases = join(base, "cases.json");
      save(cases, rows);
      const info = await inspectFile(src, "value");
      assert.equal(info.decision, "automatic", info.reason);
      const run = await convert([src, "value", dir], {
        cases,
        count: 12,
        seed: 123,
      });
      assert.equal(run.status, "PASS");
      assert.deepEqual(call(dir, rows), values);
    },
  );

test("wrong projection arities, containers and non-scalar errors stay manual", async (t) => {
  for (const expr of [
    "find(n).ok()",
    "find(n).ok_or()",
    "checked(n).err(1)",
    "find(n).ok_or(checked(n))",
  ]) {
    const { src } = project(
      t,
      helpers + "\npub fn f(n:i32)->Option<i32> {" + expr + "}",
      "projection.rs",
    );
    assert.equal((await inspectFile(src, "f")).decision, "manual", expr);
  }
});
