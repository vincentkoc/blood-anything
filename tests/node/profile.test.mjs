import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { profile, attribute } from "../../cli/profile.mjs";
import { root } from "../../cli/system.mjs";

test("profile ignores unrelated code, does not turn a ceiling into a speed claim", async () => {
  const file = join(root, "module.py");
  const result = attribute(
    root,
    [{ path: "module.py", name: "price", line: 7, language: "python" }],
    {
      elapsed: 2,
      entries: [
        [file, 7, "price", 5, 1],
        [file, 8, "price", 9, 5],
        ["<built-in>", 7, "price", 2, 1],
      ],
    },
  );
  assert.equal(result.functions.length, 1);
  assert.equal(result.functions[0].speedup_ceiling, 2);
  assert.equal(result.functions[0].share, 0.5);
  assert.equal(result.functions[0].speedup, undefined);
  assert.throws(() => attribute(root, [], { elapsed: 0 }), /duration/);
});
test("real example links only traced top-level Python calls", async () => {
  const dir = join(root, "examples"),
    args = [dir, join(dir, "exercise.py")];
  const result = await profile(args);
  assert.deepEqual(
    result.functions.map((x) => [x.path, x.name, x.calls]),
    [["pricing.py", "shipping", 3]],
  );
  assert.deepEqual((await profile(args, { "min-calls": 4 })).functions, []);
});
