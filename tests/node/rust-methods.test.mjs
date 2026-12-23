import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { call } from "../../cli/deliver.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { save } from "../../cli/system.mjs";

const option = "fn maybe(n:i32)->Option<i32>{ if n<1 {return None;} Some(n) }";
const result =
  'fn price(n:i32)->Result<i32,&\'static str> { if n<0 {return Err("negative");} Ok(n) }';

for (const [type, body, answers] of [
  ["i32", "maybe(n).unwrap_or(2) + price(n).unwrap_or(n)", [1, 2, 10]],
  ["bool", "maybe(n).is_some() && price(n).is_ok()", [false, false, true]],
  ["bool", "maybe(n).is_none() && price(n).is_err()", [true, false, false]],
])
  test("Rust variant receiver " + body, async (t) => {
    const { src, dir, base } = project(
      t,
      option +
        "\n" +
        result +
        "\npub fn value(n:i32)->" +
        type +
        " {" +
        body +
        "}",
      "variant.rs",
    );
    const cases = join(base, "rows.json");
    const rows = [[-1], [0], [5]];
    save(cases, rows);
    const info = await inspectFile(src, "value");
    assert.equal(info.decision, "automatic", info.reason);
    assert.equal(
      (
        await convert([src, "value", dir], {
          cases,
          count: 8,
          seed: 5,
          "int-range": "-100..100",
        })
      ).status,
      "PASS",
    );
    assert.deepEqual(call(dir, rows), answers);
  });

test("eager fallbacks, panicking methods and closures require review", async (t) => {
  for (const suffix of [
    "unwrap_or(n+1)",
    "unwrap_or(price(n).unwrap_or(0))",
    "unwrap()",
    "unwrap_or_else(|| 1)",
  ]) {
    const { src } = project(
      t,
      option +
        "\n" +
        result +
        "\npub fn value(n:i32)->i32 {maybe(n)." +
        suffix +
        "}",
      "variant.rs",
    );
    assert.equal((await inspectFile(src, "value")).decision, "manual");
  }
});
