import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { observe } from "../../cli/observe.mjs";
import { wireType } from "../../cli/rust/types.mjs";

test("only declared, flat Rust return variants map to portable outcomes", async (t) => {
  assert.equal(wireType("Option<usize>", true), "Option<i64>");
  assert.equal(
    wireType("Result < i32 , &'static str >", true),
    "Result<i64, str>",
  );
  assert.equal(
    wireType("std::result::Result<String, bool>", true),
    "Result<str, bool>",
  );
  for (const kind of ["Option<&str>", "Result<i64,bool>"])
    assert.throws(() => wireType(kind));
  for (const kind of [
    "Result<i32>",
    "Result<Vec<i32>,bool>",
    "Option<Result<i32,i32>>",
    "Option<f32>",
    "Outcome<i32>",
    "Result<i32,()>",
  ])
    assert.throws(() => wireType(kind, true));
  const { src } = project(
    t,
    "pub fn get(n: i32) -> Option<i32>{Some(n)}",
    "subject.rs",
  );
  const { shape } = await inspectFile(src, "get", "i64->Option<i64>");
  assert.equal(shape.result, "Option<i64>");
  await assert.rejects(
    inspectFile(src, "get", "i64->i64"),
    /differs from Rust/,
  );
  await assert.rejects(
    inspectFile(src, "get", "i64->Option<bool>"),
    /differs from Rust/,
  );
});

test("the compiled Rust original reports both variants, preserving exact tags and text", async (t) => {
  const { src } = project(
    t,
    `
 pub fn get(x: i32) -> Option<bool>{if x < 0 { None } else { Some(x>0) }}
 pub fn fee(x: i32) -> Result<i32, &'static str> {if x<0{Err("金额\\n🙂")}else{Ok(x)}}
 pub fn text(x:&str) -> Result<&str,String> { if x.is_empty(){Err(String::new())}else{Ok(x)} }
 `,
    "subject.rs",
  );
  const run = async (name, rows) =>
    observe(src, name, rows, (await inspectFile(src, name)).shape);
  assert.deepEqual(await run("get", [[-1], [0], [1]]), [null, false, true]);
  assert.deepEqual(await run("fee", [[-1], [0], [23]]), [
    { err: "金额\n🙂" },
    { ok: 0 },
    { ok: 23 },
  ]);
  assert.deepEqual(await run("text", [[""], ["hi"]]), [
    { err: "" },
    { ok: "hi" },
  ]);
});

test("Rust panics and oversized error payloads are never declared errors", async (t) => {
  const { src } = project(t, "", "subject.rs");
  for (const [body, rule] of [
    ['panic!("bad")', /bad/],
    ["Err(2147483648i64)", /outside signed/],
  ]) {
    writeFileSync(src, "pub fn f(_x:i32)->Result<i64,i64>{" + body + "}");
    const { shape } = await inspectFile(src, "f");
    assert.throws(() => observe(src, "f", [[0]], shape), rule);
  }
});
