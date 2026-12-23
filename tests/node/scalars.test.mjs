import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseFile, select } from "../../cli/syntax.mjs";
import { boundaries, literal } from "../../cli/scalars.mjs";

test("literal interpolation is always escaped for Blood", () => {
  assert.equal(literal('$cash\n"'), '"$$cash\\n\\""');
});

test("boundary discovery preserves variable positions and Unicode widths", async (t) => {
  const base = mkdtempSync(join(tmpdir(), "blood-cuts-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  for (const [ext, code] of Object.entries({
    rs: 'pub fn price(s:&str,n:i32)->bool {n>=5000 || s.len()>4 || s.starts_with("x")}',
    py: 'def price(s,n): return n>=5000 or len(s)>4 or s.startswith("x")',
    mjs: 'export function price(s,n) { return n>=5000 || s.length>4 || s.startsWith("x"); }',
    mts: 'export function price(s:string,n:number):boolean {return n>=5000 || s.length>4 || s.startsWith("x");}',
    go: 'package a\nimport "strings"\nfunc price(s string,n int) bool {return n>=5000 || len(s)>4 || strings.HasPrefix(s,"x")}',
    rb: 'def price(s,n)\n n>=5000 || s.length>4 || s.start_with?("x")\nend',
  })) {
    const file = join(base, "source." + ext);
    writeFileSync(file, code);
    const cuts = await parseFile(file, (p) => boundaries(select(p, "price")));
    for (const [i, value] of [
      [1, 5000],
      [0, "🙂🙂"],
      [0, "🙂a"],
      [0, "猫a"],
      [0, "éééé"],
      [0, "x"],
    ]) {
      assert.ok(
        cuts.some(([a, v]) => a === i && v === value),
        ext + " missing " + value,
      );
    }
  }
});
