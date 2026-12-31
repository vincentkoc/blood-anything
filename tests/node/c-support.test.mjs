import assert from "node:assert/strict";
import { test } from "node:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { drift } from "../../cli/drift.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { recording } from "../../cli/workspace.mjs";

test("C shipping kernel translates, compiles with Clang, and passes Blood differential check", async (t) => {
  const { src, dir, base } = project(
    t,
    `#include <stdbool.h>
#include <stdint.h>
int64_t shipping(int64_t subtotal, bool member) {
  return (member || subtotal >= 5000) ? 0 : 795;
}
`,
    "shipping.c",
  );
  const plan = await inspectFile(src, "shipping");
  assert.equal(plan.decision, "automatic", plan.reason);
  const cases = join(base, "cases.json");
  writeFileSync(
    cases,
    JSON.stringify([
      [4999, false],
      [5000, false],
      [0, true],
    ]),
  );
  const result = await convert([src, "shipping", dir], {
    cases,
    seed: 13,
    count: 10,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
});

test("explicit i64 contracts preserve signed C declarations across replay", async (t) => {
  const code = `#include <stdint.h>
int echo(int32_t x) { return x; }
`;
  const { src, dir, base } = project(t, code, "echo.c");
  const cases = join(base, "cases.json");
  writeFileSync(cases, JSON.stringify([[-2147483648], [-1], [0], [1]]));
  const result = await convert([src, "echo", dir], {
    types: "i64->i64",
    cases,
    seed: 42,
    count: 4,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
  const { meta } = recording(dir);
  assert.deepEqual(meta.expected, [-2147483648, -1, 0, 1]);
  assert.deepEqual(meta.c, { parameters: ["int32_t"], output: "int" });
  assert.equal((await drift([dir])).status, "PASS");
  const revision = join(base, "revision.c");
  writeFileSync(revision, code.replace("int echo", "int64_t echo"));
  await assert.rejects(drift([dir], { source: revision }), /C declaration/);
});

test("C signed integer masks preserve grouping and negative inputs", async (t) => {
  const { src, dir, base } = project(
    t,
    `#include <stdint.h>
int32_t update(int32_t pins, int32_t mask) {
  return ((pins & mask) | 2) ^ 4;
}
`,
    "pins.c",
  );
  const plan = await inspectFile(src, "update");
  assert.equal(plan.decision, "automatic", plan.reason);
  const cases = join(base, "cases.json");
  writeFileSync(
    cases,
    JSON.stringify([
      [0, 0],
      [4, 4],
      [-1, 255],
      [-1, -1],
      [-2147483648, -1],
      [2147483647, 7],
    ]),
  );
  const result = await convert([src, "update", dir], {
    cases,
    seed: 42,
    count: 8,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
});

test("C bitwise operands that may overflow 32-bit int stay manual", async (t) => {
  const { src } = project(
    t,
    `#include <stdbool.h>
bool negative(int x) { return ((x + 2147483647) | 1) < 0; }
bool widened(int x) {
  int y = x + 2147483647;
  return (y | 1) < 0;
}
bool assigned(int x) {
  x = x + 2147483647;
  return (x ^ 1) < 0;
}
int masked(int pins, int mask) { return ((pins & mask) | 2) ^ 4; }
`,
    "overflow.c",
  );
  for (const name of ["negative", "widened", "assigned"]) {
    const info = await inspectFile(src, name);
    assert.equal(info.decision, "manual", name + ": " + info.reason);
  }
  assert.equal((await inspectFile(src, "masked")).decision, "automatic");
});

test("C shifts and bitwise operations on booleans stay manual", async (t) => {
  const { src } = project(
    t,
    `#include <stdbool.h>
int shift(int x) { return x >> 1; }
int parity(bool a, bool b) { return a ^ b; }
`,
    "manual.c",
  );
  for (const name of ["shift", "parity"])
    assert.equal((await inspectFile(src, name)).decision, "manual");
});

test("C loop with mutable accumulator matches Blood natively", async (t) => {
  const { src, dir, base } = project(
    t,
    `#include <stdint.h>
int64_t sum_to(int64_t n) {
  int64_t acc = 0;
  for (int64_t i = 0; i < n; i++) {
    acc += i;
  }
  return acc;
}
`,
    "sum.c",
  );
  const plan = await inspectFile(src, "sum_to");
  assert.equal(plan.decision, "automatic", plan.reason);
  const cases = join(base, "cases.json");
  writeFileSync(cases, JSON.stringify([[0], [1], [5], [10]]));
  const result = await convert([src, "sum_to", dir], {
    cases,
    seed: 17,
    count: 8,
    "int-range": "0..30",
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
});

test("C strlen preserves UTF-8 byte counts and const char * returns match", async (t) => {
  const { src, dir, base } = project(
    t,
    `#include <stdbool.h>
#include <stdint.h>
#include <string.h>
int64_t byte_len(const char *s) {
  return (int64_t)strlen(s);
}
const char *pick(bool ok) {
  return ok ? "yes" : "no";
}
`,
    "strings.c",
  );
  const planPick = await inspectFile(src, "pick");
  assert.equal(planPick.decision, "automatic", planPick.reason);
  const pickCases = join(base, "pick.json");
  writeFileSync(pickCases, JSON.stringify([[true], [false]]));
  const pickRes = await convert([src, "pick", join(base, "pick-dir")], {
    cases: pickCases,
    seed: 19,
    count: 4,
  });
  assert.equal(pickRes.status, "PASS", JSON.stringify(pickRes));

  const lenCases = join(base, "len.json");
  writeFileSync(lenCases, JSON.stringify([[""], ["abc"], ["a🙂"]]));
  const port = join(base, "len.blood");
  writeFileSync(
    port,
    "pub fn port(a0: str) -> i64 { return a0.len().to_i64() }\n",
  );
  const lenRes = await convert([src, "byte_len", dir], {
    cases: lenCases,
    port,
    seed: 23,
    count: 6,
  });
  assert.equal(lenRes.status, "PASS", JSON.stringify(lenRes));
});

test("C functions with printf or unsupported calls remain manual", async (t) => {
  const { src } = project(
    t,
    `#include <stdio.h>
int loud(int x) {
  printf("%d\\n", x);
  return x;
}
`,
    "loud.c",
  );
  const plan = await inspectFile(src, "loud");
  assert.equal(plan.decision, "manual");
});
