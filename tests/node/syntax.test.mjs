import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  writeFileSync,
  symlinkSync,
  mkdtempSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scan } from "../../cli/analyze.mjs";
import { parseFile, select } from "../../cli/syntax.mjs";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "blood-plan-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return (file, code) => {
    if (!file) return dir;
    const path = join(dir, file);
    writeFileSync(path, code);
    return path;
  };
}

test("static scan respects file boundaries, ignored folders and invalid syntax", async (t) => {
  const write = fixture(t);
  const root = write();
  const py = write(
    "main.py",
    'raise RuntimeError("do not execute")\ndef price(a:int, /, b:bool)->int: return a',
  );
  write("private.mjs", "function hidden(x){ return x }");
  write("main.mjs", "export const charge = n => n;");
  write("a.d.ts", "export function fake(x:number):number;");
  write("math.mts", "export function value(x: number): number {return x}");
  write("text.rb", "def amount(x, y)\n x\nend");
  write(
    "calc.go",
    "package demo\nfunc Add(a,b int32,ok bool) int32 { return a }",
  );
  write("bad.py", "def no(");
  write("gen.py", "# @generated\ndef hidden(x):return x");
  mkdirSync(join(root, "node_modules"));
  write("node_modules/lib.py", "def hidden(x):return x");
  symlinkSync(py, join(root, "linked.py"));
  const info = await scan(root);
  assert.deepEqual(
    info.entries.map((x) => [x.name, x.params]),
    [
      ["Add", ["a", "b", "ok"]],
      ["charge", ["n"]],
      ["price", ["a", "b"]],
      ["value", ["x"]],
      ["amount", ["x", "y"]],
    ],
  );
  assert.deepEqual(
    info.skipped.map((x) => x.path),
    ["bad.py"],
  );
  assert.ok(!existsSync(join(root, "__pycache__")));
  await assert.rejects(scan(join(root, "linked.py")), /expected/);
});

test("deferred and ambiguous calls are reported before execution", async (t) => {
  const write = fixture(t);
  const file = write(
    "file.mjs",
    "export async function nope(s){return s}\nexport function* many(){yield 1}\nexport function rest(...xs){return xs}",
  );
  for (const name of ["nope", "many", "rest", "missing"]) {
    await assert.rejects(
      parseFile(file, (p) => select(p, name)),
      /outside|top-level/,
    );
  }
  const dup = write("dup.py", "def a(x):return 1\ndef a(x):return 2");
  await assert.rejects(
    parseFile(dup, (p) => select(p, "a")),
    /expected one/,
  );
});
