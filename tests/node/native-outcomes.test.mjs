import { test } from "node:test";
import assert from "node:assert/strict";
import { scratch } from "../../cli/system.mjs";
import { harness, compilePort, replay } from "../../cli/native.mjs";

for (const [result, body, values] of [
  ["Option<str>", 'if a0 { .Some("🙂") } else { .None }', ["🙂", null]],
  ["Option<bool>", "if a0 { .Some(false) } else { .None }", [false, null]],
  [
    "Result<i64, str>",
    'if a0 { .Ok(-17) } else { .Err("bad\\n🙂") }',
    [{ ok: -17 }, { err: "bad\n🙂" }],
  ],
  [
    "Result<str, bool>",
    'if a0 { .Ok("ok\\\"") } else { .Err(false) }',
    [{ ok: 'ok"' }, { err: false }],
  ],
]) {
  test("Blood native runner keeps " + result + " variants distinct", () =>
    scratch((tmp) => {
      const target = {
        code: "pub fn port(a0: bool) -> " + result + " { " + body + " }",
        types: ["bool"],
        result,
        tests: null,
      };
      const generated = harness(target.code, target);
      assert.ok(!generated.includes("@WRITE@"));
      const built = compilePort(tmp, target, false);
      assert.deepEqual(
        replay(built.path, [[true], [false]], target.result),
        values,
      );
    }),
  );
}
test("the substituted harness never rewrites marker-like user content", () => {
  const target = { types: ["bool"], result: "Result<str, bool>" };
  const body = 'pub fn port(a0: bool) -> Result<str, bool> { .Ok("@WRITE@") }';
  assert.ok(harness(body, target).includes(body));
});
