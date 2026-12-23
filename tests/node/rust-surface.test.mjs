import { test } from "node:test";
import assert from "node:assert/strict";
import { otherExports } from "../../cli/surface.mjs";
import { parseText, select } from "../../cli/syntax.mjs";

test("Rust inventory keeps types, namespaces, re-exports and associated functions visible", async () => {
  const code =
    "use std::cmp; pub struct Fee; impl Fee { pub fn new()->Self{Self} fn calc(){} } pub mod invoices{} pub use invoices::*; pub const RATE:i32=1; pub fn price(n:i32)->i32{n}";
  await parseText("rust", code, (p) => {
    assert.deepEqual(
      otherExports(p).map((row) => row.name),
      ["Fee", "new", "invoices", null, "RATE"],
    );
    assert.equal(select(p, "price").name, "price");
  });
});
test("standalone Rust admission refuses external source and build-time inputs before running rustc", async () => {
  for (const fragment of [
    "mod external;",
    "use serde::Serialize;",
    "use {std::cmp,other::Rate};",
    'const X:&str=include_str!("neighbor.txt");',
    'const X:&str=std::env!("TARGET");',
    '#[path="external.rs"] mod ext;',
    "extern crate other;",
  ]) {
    await parseText("rust", fragment + " pub fn f(n:i32)->i32{n}", (p) =>
      assert.throws(() => select(p, "f"), /standalone/),
    );
  }
});
