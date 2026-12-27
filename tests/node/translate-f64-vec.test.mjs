import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { signature } from "../../cli/contract.mjs";
import { convert } from "../../cli/convert.mjs";
import { parseText, select } from "../../cli/syntax.mjs";
import { translate } from "../../cli/translate.mjs";
import { project } from "./fixture.mjs";

function draft(lang, source, types, symbolName = "port") {
  return parseText(lang, source, (parsed) => {
    const fn = select(parsed, "f");
    return translate(parsed, fn, signature(fn, types), { symbolName });
  });
}

test("automatic f64 and vector drafts replay against the JavaScript originals", async (t) => {
  for (const [source, types, rows] of [
    [
      `export function f(x) {
      let v = -x;
      v += 0.25;
      v -= 1.0;
      v *= 2;
      return x < 0 ? Math.abs(v) / 2.0 : Math.max(0, Math.min(v, 1.5));
    }`,
      "f64->f64",
      [[-3.5], [0], [1.25], [5]],
    ],
    [
      `export function f(xs) {
      const result = [];
      for (const x of xs) {
        if (x.length === 0) continue;
        result.push(x);
      }
      return result;
    }`,
      "Vec<str>->Vec<str>",
      [[[]], [["a", "", "🙂"]]],
    ],
  ]) {
    const { base, src, dir } = project(t, source, "source.mjs");
    const cases = join(base, "cases.json");
    writeFileSync(cases, JSON.stringify(rows));
    const result = await convert([src, "f", dir], {
      types,
      cases,
      count: 6,
      seed: 19,
    });
    assert.equal(result.status, "PASS", JSON.stringify(result));
  }
});

test("Blood checks and runs generated helpers, collection loops and signed arithmetic", async (t) => {
  const { dir } = project(t);
  mkdirSync(dir);
  writeFileSync(join(dir, "package.blood"), 'Package { name: "lowering" }');
  const functions = [
    [
      "ratio",
      "javascript",
      "export const f = (x,d) => (x + 1e-2) / d",
      "f64,f64->f64",
    ],
    [
      "flags",
      "typescript",
      "export function f(xs:boolean[]):boolean[] {const ys:boolean[] = []; for (const x of xs) ys.push(!x); return ys;}",
    ],
    [
      "magnitude",
      "c",
      "double f(double x) {double y = -0.5; y += x; return fmax(fabs(y), 1.0);}",
    ],
    ["last", "python", "def f(xs: list[str], i: int) -> str: return xs[i]"],
    [
      "at",
      "javascript",
      "export const f = (xs,i) => xs[i]",
      "Vec<i64>,i64->i64",
    ],
    [
      "floor_pair",
      "python",
      "def f(a: int,b: int)->int: return 10 * (a // b) + a % b",
    ],
    ["rust_pair", "rust", "pub fn f(a:i64,b:i64)->i64 {10 * (a / b) + a % b}"],
    [
      "build",
      "go",
      `package p
func f(xs []int) []int {
  ys := []int{1,2}
  for _, x := range xs { ys = append(ys, x) }
  return ys
}`,
    ],
    [
      "sum_vec",
      "rust",
      `pub fn f(n:i64)->i64 {
      let mut xs:Vec<i64> = vec![1,-2];
      xs.push(n);
      let mut total = xs.len() as i64;
      for x in xs { total += x; }
      total
    }`,
    ],
    [
      "copy_ints",
      "python",
      `def f(xs: list[int])->list[int]:
    ys = []
    for x in xs:
        ys.append(x + len(xs))
    return ys`,
    ],
    [
      "fact",
      "javascript",
      `const factorial = n => n <= 1 ? 1 : n * factorial(n-1);
export const f = n => factorial(n) + factorial(n);`,
      "i64->i64",
    ],
    [
      "odds_c",
      "c",
      "int f(int n){int s=0; for(int i=0;i<n;i++){if(i%2==0) continue; s+=i;} return s;}",
    ],
    [
      "odds_go",
      "go",
      "package p\nfunc f(n int) int {s:=0; for i:=0;i<n;i++ {if i%2==0 {continue};s+=i}; return s}",
    ],
    [
      "odds",
      "javascript",
      `export function f(n){
      let sum = 0;
      for (let i=0;i<n;i++){
        if (i%2===0) continue;
        let j=1;
        while(j>0){ j--; continue; }
        sum+=i;
      }
      return sum;
    }`,
      "i64->i64",
    ],
  ];
  let code = "namespace lowering\n";
  for (const [name, lang, source, types] of functions)
    code += await draft(lang, source, types, name);
  assert.equal(code.match(/priv fn helper_/g).length, 1);
  assert.match(code, /assert d != 0\.0/);
  assert.match(code, /assert i >= 0/);
  assert.doesNotMatch(code, /\blet mut\b|\bdbg\(|;|\/\*/);
  writeFileSync(
    join(dir, "lib.blood"),
    code +
      `
test "boundaries" {
    assert ratio(1.99, 2.0) == 1.0
    assert magnitude(-1.5) == 2.0
    assert flags([true, false])[1u64]
    assert last(["abc", "def"], -1) == "def"
    assert at([3, 5], 1) == 5
    assert floor_pair(-7, 3) == -28
    assert floor_pair(7, -3) == -32
    assert rust_pair(-7, 3) == -21
    assert build([4, 5])[3u64] == 5
    assert sum_vec(9) == 11
    assert copy_ints([2, 1])[0u64] == 4
    assert fact(5) == 240
    assert odds_c(7) == 9
    assert odds_go(7) == 9
    assert odds(7) == 9
}
`,
  );
  for (const command of ["check", "lint", "test"]) {
    const run = spawnSync("blood", [command], {
      cwd: dir,
      encoding: "utf8",
      timeout: 30000,
    });
    assert.equal(run.status, 0, run.error?.message ?? run.stdout + run.stderr);
  }
});

test("recursive helpers reuse declared and inferred signatures", async () => {
  for (const [lang, src, types] of [
    [
      "python",
      `def scale(x: float, n: int) -> float:
    if n <= 0: return x
    return scale(x * 0.5, n-1)
def f(x,n): return scale(x,n)`,
      "f64,i64->f64",
    ],
    [
      "javascript",
      `function copy(xs,n) {
      if(n<=0) return xs;
      return copy(xs,n-1);
    }
    export function f(xs,n){return copy(xs,n)}`,
      "Vec<bool>,i64->Vec<bool>",
    ],
    [
      "rust",
      `fn sum(xs:Vec<i64>,n:i64)->i64 {
      if n <= 0 {return 0;}
      xs[0] + sum(xs,n-1)
    }
    pub fn f(n:i64)->i64 {sum(vec![2],n)}`,
    ],
  ]) {
    const code = await draft(lang, src, types);
    assert.equal(code.match(/priv fn helper_/g).length, 1);
    assert.equal(code.match(/helper_0\(/g).length, 3);
    if (lang === "javascript") assert.match(code, /return a0\.clone\(\)/);
  }
});

test("source division and vector literal forms retain their semantics", async () => {
  assert.match(
    await draft(
      "typescript",
      "function count(xs:number[]):number{return xs.length} export function f(n:number):number{return n + count([])}",
    ),
    /helper_0\(Vec.new<i64>\(\)\)/,
  );
  assert.match(
    await draft("ruby", "def f(x,y)\n x / y + x % y\nend", "i64,i64->i64"),
    /floor_div\(a0, a1\) \+ floor_mod/,
  );
  assert.match(
    await draft("javascript", "export const f=(x,y)=>x%y", "i64,i64->i64"),
    /a0 % a1/,
  );
  for (const [lang, src] of [
    ["go", "package p\nfunc f(x,y int) int {return x/y+x%y}"],
    ["c", "int f(int x,int y){return x/y+x%y;}"],
  ])
    assert.match(await draft(lang, src), /\(a0 \/ a1\) \+ \(a0 % a1\)/);
  assert.match(
    await draft(
      "javascript",
      "export const f=x=>[x,true,false]",
      "bool->Vec<bool>",
    ),
    /\[a0, true, false\]/,
  );
  assert.match(
    await draft("python", "def f(xs: list[str])->list[str]: return []"),
    /Vec.new<str>/,
  );
  assert.match(
    await draft("javascript", "export const f=xs=>xs.length", "Vec<bool>->i64"),
    /a0.len\(\).to_i64\(\)/,
  );
  assert.match(
    await draft("javascript", "export const f=xs=>xs", "Vec<str>->Vec<str>"),
    /return a0.clone\(\)/,
  );
});

test("reject invalid numbers, ambiguous recursion, effects and unsafe vector operations", async () => {
  for (const expr of [
    "-0",
    "-0.0",
    "-(0.0)",
    "Infinity",
    "NaN",
    "1e999",
    "2147483648",
    "x / 0.0",
    "x / 0",
  ])
    await assert.rejects(
      draft("javascript", "export const f=x=>" + expr, "f64->f64"),
      /cannot draft/,
    );
  for (const [source, types] of [
    ["export const f=x=>x%0", "i64->i64"],
    ["export const f=x=>[x,true]", "i64->Vec<i64>"],
    ["export const f=x=>[x,,x]", "i64->Vec<i64>"],
    ["export const f=xs=>xs[-1]", "Vec<i64>->i64"],
    ["export const f=xs=>xs[true]", "Vec<i64>->i64"],
    ["export function f(xs){xs.push(2);return xs}", "Vec<i64>->Vec<i64>"],
    ["export function f(x){let v=[];v.push(true);return v}", "i64->Vec<i64>"],
    ["export function f(x){console.log(x);return x}", "f64->f64"],
    ["function g(x){return g(x)} export const f=x=>g(x)", "i64->i64"],
    [
      "function g(x){if(x<1)return 1;return g(true)} export const f=x=>g(x)",
      "i64->i64",
    ],
  ])
    await assert.rejects(draft("javascript", source, types), /cannot draft/);
  await assert.rejects(
    draft("python", "def f(x): return x // 0", "i64->i64"),
    /nonzero/,
  );
});
