import { test } from "node:test";
import assert from "node:assert/strict";
import { parseText, functions, select } from "../../cli/syntax.mjs";

test("a module indexes names once and keeps duplicate and prototype-like identifiers explicit", async () => {
  const body = Array.from(
    { length: 600 },
    (_, i) => "export const f" + i + " = (n:number):number=>n;",
  ).join("\n");
  await parseText(
    "typescript",
    body + "\nexport function constructor(a:number):number {return a}",
    (parsed) => {
      assert.equal(functions(parsed).length, 601);
      assert.strictEqual(functions(parsed), functions(parsed));
      assert.strictEqual(
        select(parsed, "constructor"),
        functions(parsed).at(-1),
      );
      for (const fn of functions(parsed))
        assert.strictEqual(select(parsed, fn.name), fn);
    },
  );
  await parseText("python", "def f(x):return x\ndef f(y):return y", (p) =>
    assert.throws(() => select(p, "f"), /expected one/),
  );
});
