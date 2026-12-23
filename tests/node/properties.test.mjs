import { validateRules } from "../../cli/properties.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { root, readJson } from "../../cli/system.mjs";
import { evaluate } from "../../cli/properties.mjs";

test("the same language handles shipping rules and Unicode string properties", async () => {
  const fees = readJson(join(root, "examples/properties.json"));
  const html = readJson(join(root, "examples/escape/properties.json"));
  assert.equal(
    await evaluate(
      fees,
      [
        [4999, false],
        [5000, false],
        [7, true],
      ],
      [795, 0, 0],
      "original",
    ),
    null,
  );
  assert.equal(
    (await evaluate(fees, [[5000, false]], [795], "port")).property,
    "free shipping",
  );
  assert.equal(
    await evaluate(html, [['<猫🙂"', true]], ["&lt;猫🙂&quot;"], "original"),
    null,
  );
  assert.equal(
    await evaluate(
      { points: "len(result)==1 and result > '猫'" },
      [["a"]],
      ["🙂"],
      "original",
    ),
    null,
  );
});
test("a true branch cannot hide malformed logic or execute a property", async () => {
  for (const expr of [
    "True",
    "result",
    "len(result)",
    "result == 1 or a9 == 0",
    "result == True",
    "result + 1",
    "result in [1, False]",
    "__import__('sys') or result",
    "result == 1; True",
  ]) {
    await assert.rejects(evaluate({ bad: expr }, [[0]], [1], "port"));
  }
});

test("preflight validates every property declaration before evaluating rows", () => {
  for (const invalid of [
    null,
    [],
    {},
    { foo: 1 },
    { foo: "   " },
    { " ": "result == 1" },
    { foo: "x".repeat(513) },
  ])
    assert.throws(() => validateRules(invalid), /named/);
  assert.deepEqual(validateRules({ threshold: "result > a0" }), [
    ["threshold", "result > a0"],
  ]);
});
