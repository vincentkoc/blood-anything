import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { approved } from "../../cli/gate.mjs";
import { save } from "../../cli/system.mjs";

for (const [signature, body, expected] of [
  ["s:&str)->usize", "s.len()", [5, 0, 3, 6]],
  ["s:&str)->usize", "s.chars().count()", [2, 0, 2, 6]],
  [
    "s:String)->bool",
    's.is_empty() || s.starts_with("a") && s.contains("🙂") || s.ends_with("z")',
    [true, true, true, false],
  ],
  ["s:&str)->String", 's.replace("aa","$")', ["a🙂", "", "éz", "$$$"]],
  ["s:&str)->String", 's.to_owned() + "!"', ["a🙂!", "!", "éz!", "aaaaaa!"]],
]) {
  test("native Rust string port preserves " + body, async (t) => {
    const { src, base, dir } = project(
      t,
      "pub fn f(" + signature + "{" + body + "}",
      "labels.rs",
    );
    const cases = join(base, "cases.json");
    save(cases, [["a🙂"], [""], ["éz"], ["aaaaaa"]]);
    const result = await convert([src, "f", dir], {
      cases,
      count: 11,
      seed: 99,
    });
    assert.equal(result.status, "PASS");
    assert.deepEqual(approved(dir).expected.slice(0, 4), expected);
  });
}
