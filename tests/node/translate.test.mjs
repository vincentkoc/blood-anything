import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseFile, select } from "../../cli/syntax.mjs";
import { signature } from "../../cli/contract.mjs";
import { translate } from "../../cli/translate.mjs";

async function draft(ext, source, types) {
  const base = mkdtempSync(join(tmpdir(), "blood-draft-"));
  try {
    const file = join(base, "source." + ext);
    writeFileSync(file, source);
    return await parseFile(file, (p) => {
      const fn = select(p, "f");
      return translate(p, fn, signature(fn, types));
    });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

test("translate guards, literals, string ownership, lengths and helpers", async () => {
  const js = await draft(
    "mjs",
    'export const f = s => s.length > 3 ? "$" + s : s;',
    "str->str",
  );
  assert.ok(
    js.includes("utf16_units") &&
      js.includes('"$$"') &&
      js.includes(".clone()"),
  );
  const ts = await draft(
    "mts",
    "export function f(n:number): number {const v = Math.abs(n); if(v>5) return 5; return v}",
  );
  assert.ok(ts.includes("absolute") && ts.includes("if ("));
  const py = await draft(
    "py",
    'def clamp(n:int)->int: return min(5,max(0,n))\ndef f(n:int)->int:\n    "doc"\n    return clamp(n) if 0 <= n < 5 else n % 2',
  );
  assert.ok(
    py.includes("floor_mod") && py.includes("helper_0") && py.includes("&&"),
  );
  const go = await draft(
    "go",
    'package p\nimport "strings"\nfunc f(s string) int { v:=len(s); if strings.HasSuffix(s,"a"){return v};return 0 }',
  );
  assert.ok(go.includes("ends_with") && go.includes(".len()"));
  const ruby = await draft(
    "rb",
    'def f(s,n)\n return n / -3 if s.start_with?("a")\n s.length + n % 5\nend',
    "str,int->int",
  );
  assert.ok(
    ruby.includes("floor_div") &&
      ruby.includes("floor_mod") &&
      ruby.includes("code_points"),
  );
});

test("refuse unsupported syntax rather than selecting a plausible subtree", async () => {
  for (const [lang, source] of [
    ["py", "def f(n): return f(n)"],
    ["mjs", "export function f(n){ console.log(n); return n}"],
    ["mjs", "export function f(n){ {const n=2;} return n}"],
    ["mts", "export const f=(n:number)=>n??0"],
    ["go", "package p\nfunc f(n int) int {if v:=n;v>1{return 1};return 0}"],
    ["py", "def f(n): return 2 // n"],
    ["py", "def f(n): return n if n else 0"],
    ["rb", "def f(n)\nputs n\nn\nend"],
  ]) {
    await assert.rejects(draft(lang, source, "i64->i64"), /cannot draft/);
  }
});
