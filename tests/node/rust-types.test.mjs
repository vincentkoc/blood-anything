import { test } from "node:test";
import assert from "node:assert/strict";
import { parseText, select, functions } from "../../cli/syntax.mjs";
import { signature } from "../../cli/contract.mjs";

test("Rust signature overrides accept the full declaration or the full wire type", async () => {
  await parseText(
    "rust",
    [
      "pub fn rate(n:i32,tag:&str)->Result<i32, &'static str>{Ok(n)}",
      "pub fn size(s:&str)->Option<usize>{Some(s.len())}",
      "pub fn fee(n:i64)->i64{n}",
    ].join("\n"),
    (p) => {
      const rate = select(p, "rate"),
        size = select(p, "size");
      for (const declaration of [
        "i32, &str -> Result<i32,&'static str>",
        "i64,str->Result<i64, str>",
      ])
        assert.deepEqual(signature(rate, declaration), signature(rate));
      assert.deepEqual(
        signature(size, "&str -> Option < usize >"),
        signature(size),
      );
      for (const invalid of [
        "i32, String->Result<i32,&'static str>",
        "i32,&str->Result<i64,&'static str>",
        "i32,&str->Result<i32,&'staticstr>",
        "i64,str->Result<str,i64>",
      ])
        assert.throws(() => signature(rate, invalid));
      assert.throws(() => signature(select(p, "fee"), "i32->i32"));
    },
  );
});

test("only public Rust functions with concrete supported scalar signatures are admitted", async () => {
  const code = [
    "fn hidden(x:i32)->i32{x}",
    "pub(crate) fn internal(x:i32)->i32{x}",
    "pub fn fee(n:i32,member:bool)->i64 {if member{0}else{n as i64}}",
    "pub fn label(s:&str,tag:String)->String {tag+s}",
    "pub fn size(s:&str)->usize{s.len()}",
    "pub async fn later(n:i32)->i32{n}",
    "pub fn generic<T>(x:T)->T{x}",
    "pub fn change(x:&mut i32)->i32{*x}",
    "pub fn too_wide(x:u64)->u64{x}",
    "pub fn silent(x:i32){}",
  ].join("\n");
  await parseText("rust", code, (p) => {
    assert.deepEqual(
      functions(p).map((f) => f.name),
      [
        "fee",
        "label",
        "size",
        "later",
        "generic",
        "change",
        "too_wide",
        "silent",
      ],
    );
    const fee = select(p, "fee");
    assert.deepEqual(signature(fee), {
      types: ["i64", "bool"],
      result: "i64",
      rust: { parameters: ["i32", "bool"], output: "i64" },
    });
    assert.equal(signature(select(p, "label")).result, "str");
    assert.equal(signature(select(p, "size")).result, "i64");
    assert.throws(() => signature(fee, "str,bool->i64"), /differs from Rust/);
    for (const name of [
      "hidden",
      "internal",
      "later",
      "generic",
      "change",
      "too_wide",
      "silent",
    ])
      assert.throws(() => signature(select(p, name), "i64->i64"));
  });
});
