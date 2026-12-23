import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectFile } from "../../cli/plan.mjs";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { functions, parseFile } from "../../cli/syntax.mjs";

for (const [ext, code] of [
  [
    "rs",
    "fn half(n:i32)->i32{n/2} fn clamp(n:i32)->i32{if n<1{0}else{half(n)}} pub fn f(n:i32)->i32{clamp(n)+clamp(n)}",
  ],
  [
    "go",
    "package a\nfunc half(n int)int{return n/2}\nfunc clamp(n int)int{if n<1{return 0};return half(n)}\nfunc f(n int)int{return clamp(n)+clamp(n)}",
  ],
  [
    "mts",
    "const dec=(n:number):number=>n-1; function clamp(n:number):number{if(n<1)return 0;return dec(n)} export function f(n:number):number{return clamp(n)+clamp(n)}",
  ],
]) {
  test(
    "native replay of nested " + ext + " helpers keeps the discovery boundary",
    async (t) => {
      const { src, dir } = project(t, code, "fees." + ext);
      if (ext !== "go")
        assert.deepEqual(
          await parseFile(src, (p) => functions(p).map((f) => f.name)),
          ["f"],
        );
      const draft = await inspectFile(src, "f");
      assert.equal(draft.decision, "automatic", draft.reason);
      assert.equal(draft.code.match(/priv fn helper_/g).length, 2);
      const result = await convert([src, "f", dir], {
        count: 10,
        seed: 63,
        "int-range": "-100..100",
      });
      assert.equal(result.status, "PASS");
    },
  );
}
test("recursive or mistyped helpers never produce an automatic port", async (t) => {
  for (const code of [
    "fn g(x:i32)->i32{f(x)}",
    "fn g(x:bool)->i32{0}",
    "fn g<T>(x:T)->T{x}",
  ]) {
    const { src } = project(
      t,
      code + " pub fn f(x:i32)->i32{g(x)}",
      "private.rs",
    );
    assert.equal((await inspectFile(src, "f")).decision, "manual");
  }
});
