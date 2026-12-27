import assert from "node:assert/strict";
import { test } from "node:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { inspectFile } from "../../cli/plan.mjs";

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
