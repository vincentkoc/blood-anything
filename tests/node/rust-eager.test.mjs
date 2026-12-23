import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { save } from "../../cli/system.mjs";
import { convert } from "../../cli/convert.mjs";
import { call } from "../../cli/deliver.mjs";

const header = `fn find(n:i32)->Option<i32>{if n<0{return None;} Some(n)}
fn code(n:i32)->Result<i32,i32>{if n==7{return Err(99);} Ok(4)}
pub fn fee(n:i32)->Result<i32,i32>`;

for (const [expr, missing] of [
  ["find(n).unwrap_or(code(n)?)", { ok: 4 }],
  ["find(n).ok_or(code(n)?)?", { err: 4 }],
  ["find(n).ok_or(3).unwrap_or(code(n)?)", { ok: 4 }],
])
  test(
    "a present value cannot skip an eager fallback in " + expr,
    async (t) => {
      const { src, base, dir } = project(
        t,
        header + " {let value=" + expr + "; Ok(value)}",
        "fallback.rs",
      );
      const cases = join(base, "rows.json");
      const rows = [[-1], [3], [7]];
      save(cases, rows);
      const report = await convert([src, "fee", dir], {
        cases,
        count: 8,
        seed: 22,
      });
      assert.equal(report.status, "PASS");
      assert.deepEqual(call(dir, rows), [missing, { ok: 3 }, { err: 99 }]);
    },
  );

test("arithmetic defaults and nested projections keep their evaluation order on a bounded input", async (t) => {
  const { src, base, dir } = project(
    t,
    header + " {Ok(find(n).unwrap_or(code(n).unwrap_or(n+1)))}",
    "fallback.rs",
  );
  const cases = join(base, "rows.json");
  const rows = [[-1], [2], [7]];
  save(cases, rows);
  assert.equal(
    (
      await convert([src, "fee", dir], {
        cases,
        count: 8,
        seed: 123,
        "int-range": "-200..200",
      })
    ).status,
    "PASS",
  );
  assert.deepEqual(call(dir, rows), [{ ok: 4 }, { ok: 2 }, { ok: 7 }]);
});
