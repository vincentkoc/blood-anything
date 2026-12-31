import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { convert } from "../../cli/convert.mjs";
import { observe } from "../../cli/observe.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { prepare, record } from "../../cli/workspace.mjs";
import { project } from "./fixture.mjs";

const slices = [
  ["[]int", "Vec<i64>", [1, -2, 3], [-2147483648, 2147483647]],
  ["[]string", "Vec<str>", ["a", ""], ["猫", "🙂"]],
  ["[]bool", "Vec<bool>", [true, false], [false]],
];

for (const [go, vec, first, second] of slices) {
  test("Go observer reads and returns " + go, (t) => {
    const { src } = project(
      t,
      `package demo
func Echo(xs ${go}) ${go} { return xs }
`,
      "source.go",
    );
    assert.deepEqual(
      observe(src, "Echo", [[[]], [first], [second]], {
        types: [vec],
        result: vec,
      }),
      [[], first, second],
    );
  });

  test("Go functions using " + go + " convert and record", async (t) => {
    const { base, src, dir } = project(
      t,
      `package demo
func Pick(xs ${go}, fallback ${go.slice(2)}) ${go.slice(2)} {
  if len(xs) > 0 { return xs[0] }
  return fallback
}
func Echo(xs ${go}) ${go} { return xs }
`,
      "source.go",
    );
    const cases = join(base, "cases.json");
    const element = vec.slice(4, -1);
    writeFileSync(
      cases,
      JSON.stringify([
        [first, first[0]],
        [[], second[0]],
      ]),
    );
    const info = await inspectFile(src, "Pick");
    assert.equal(info.decision, "automatic");
    assert.deepEqual(info.shape, { types: [vec, element], result: element });
    const result = await convert([src, "Pick", dir], { cases, seed: 42 });
    assert.equal(result.status, "PASS", JSON.stringify(result));

    writeFileSync(cases, JSON.stringify([[first], [second], [[]]]));
    const echoed = await convert([src, "Echo", join(base, "echo")], {
      cases,
      seed: 42,
    });
    assert.equal(echoed.status, "PASS", JSON.stringify(echoed));

    const manual = join(base, "manual");
    await prepare([src, "Echo", manual], {
      cases,
      types: vec + "->" + vec,
    });
    assert.equal((await record(manual)).status, "RECORDED");
  });
}

test("Go observer snapshots each slice result before the next call", (t) => {
  const { src } = project(
    t,
    `package demo
var buffer = make([]int, 1)
func Reuse(n int) []int { buffer[0] = n; return buffer }
`,
    "source.go",
  );
  assert.deepEqual(
    observe(src, "Reuse", [[1], [2]], { types: ["i64"], result: "Vec<i64>" }),
    [[1], [2]],
  );
});

test("Go slice results outside the vector contract are rejected", (t) => {
  const { src } = project(
    t,
    `package demo
func Invalid(n int) []string { return []string{string([]byte{255})} }
func Wide(n int) []int { return []int{n << 31} }
func Nil(n int) []int { var xs []int; return xs }
func Bytes(xs []byte) int { return len(xs) }
`,
    "source.go",
  );
  assert.throws(
    () =>
      observe(src, "Invalid", [[0]], { types: ["i64"], result: "Vec<str>" }),
    /invalid UTF-8/,
  );
  assert.throws(
    () => observe(src, "Wide", [[1]], { types: ["i64"], result: "Vec<i64>" }),
    /result type differs/,
  );
  assert.throws(
    () => observe(src, "Nil", [[0]], { types: ["i64"], result: "Vec<i64>" }),
    /result type differs/,
  );
  assert.throws(
    () => observe(src, "Bytes", [[0]], { types: ["i64"], result: "i64" }),
    /unsupported type: \[\]uint8/,
  );
});
