import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { signature } from "../../cli/contract.mjs";
import { prepare } from "../../cli/workspace.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { project } from "./fixture.mjs";

test("a supplied contract may fill gaps but cannot contradict annotations", () => {
  const fn = { params: [{ type: "int32" }, {}], result: "boolean" };
  assert.deepEqual(signature(fn, "i64,str->bool"), {
    types: ["i64", "str"],
    result: "bool",
  });
  assert.throws(() => signature(fn, "str,str->bool"), /argument 1/);
  assert.throws(() => signature(fn, "i64,str->i64"), /source result/);
  assert.throws(
    () => signature({ params: [{ type: "Date" }] }, "i64->str"),
    /unsupported scalar/,
  );
});

for (const [file, code] of [
  ["price.mts", "export function f(x: number): boolean { return x > 0; }"],
  ["price.py", "def f(x: int) -> bool:\n    return x > 0\n"],
  ["price.go", "package price\nfunc f(x int) bool { return x > 0 }\n"],
])
  test(
    file + " keeps declarations on inspection and manual bridge",
    async (t) => {
      const { src, dir } = project(t, code, file);
      const shape = (await inspectFile(src, "f", "i64->bool")).shape;
      assert.deepEqual(shape, { types: ["i64"], result: "bool" });
      await assert.rejects(inspectFile(src, "f", "bool->bool"), /argument 1/);
      await assert.rejects(
        prepare([src, "f", dir], { types: "i64->str" }),
        /source result/,
      );
      assert.equal(existsSync(dir), false);
    },
  );
