import assert from "node:assert/strict";
import { test } from "node:test";
import { scan } from "../../cli/analyze.mjs";
import { plan } from "../../cli/plan.mjs";
import { parseText } from "../../cli/syntax.mjs";
import { project } from "./fixture.mjs";

test("Go allocation expressions preserve discovery of other functions", async (t) => {
  const { base, src } = project(
    t,
    `package demo

func Twice(n int) int { return 2 * n }
func PlusOne(n int) int { return *new(n + 1) }
`,
    "demo.go",
  );
  const result = await plan([base]);
  assert.deepEqual(result.skipped, []);
  assert.deepEqual(
    result.entries.map((e) => [e.name, e.decision]),
    [
      ["Twice", "automatic"],
      ["PlusOne", "manual"],
    ],
  );
  assert.match(result.entries[1].reason, /unsupported call new/);
  assert.deepEqual(
    (await scan(src)).entries.map((e) => e.name),
    ["Twice", "PlusOne"],
  );
});

test("Go discovery accepts expression allocations alongside type allocations", async () => {
  const expressions = [
    'new("🙂 new(1 + )")',
    "new(3,)",
    "new( /* comment */ n + 1)",
    "new([]int{1, 2})",
    "new(*new(n + 1))",
    "new(*new([]int))",
    "new(func() int { return n }())",
    "new(-n)",
    "consume(\n    new(n + 1),\n  )",
    "new /* comment\r */ (n + 1)",
    "new(1 + 2,\n)",
    "new(n +\n  1)",
    "new(func() int {\n    return n\n  }())",
    "new([]int{\n    1,\n    2,\n  })",
  ];
  for (const expression of expressions) {
    const source = `package demo
// 🙂
var allocated = ${expression}
func F(n int) int {
  _ = new([]int)
  _ = new(map[string]int)
  _ = ${expression}
  return n
}
`;
    await parseText("go", source, ({ root, text }) => {
      assert.equal(root.text, source);
      assert.equal(text, source);
      const calls = root.descendantsOfType("call_expression");
      assert.ok(
        calls.some((c) => c.text === expression),
        expression,
      );
    });
  }
});

test("Go allocation after a trailing decimal point is not a selector", async () => {
  const source = `package demo
type Config struct{ Rate float64 }
func (c *Config) Apply() {}
func F() {
  rate := 1.
  new(Config{Rate: rate}).Apply()
}
`;
  await parseText("go", source, ({ root }) => {
    assert.ok(
      root
        .descendantsOfType("call_expression")
        .some((c) => c.text === "new(Config{Rate: rate})"),
    );
  });
  const hex = `package demo
func G() int {
  return 0xE+new([1]int{1})[0]
}
`;
  await parseText("go", hex, ({ root }) => {
    assert.ok(
      root
        .descendantsOfType("call_expression")
        .some((c) => c.text === "new([1]int{1})"),
    );
  });
});

test("Go allocation expressions do not hide malformed syntax", async (t) => {
  for (const body of [
    "_ = new(n + )",
    "_ = new(123oops)",
    "_ = new(1, 2)",
    "_ = new(xs...)",
    "_ = new(n + 1",
    "_ = new(1 + 2\n)",
    "_ = new(1.\n)",
    "consume(new(n + 1)\n)",
    "consume(func() int { return *new(n + 1) }\n)",
    "_ = new(func() int {\nswitch n {\ncase 1\n:\n}\nreturn n\n}())",
    "_ = new(n\n+ 1)",
    "_ = new(n /* break\n */ + 1)",
    "_ = new([]int{1, 2\n})",
    "_ = new(func() int { return n }\n())",
    "_ = new(n + 1)\nreturn n +",
    '_ = "new(1)"\n// new(2)\nreturn n +',
  ]) {
    const source = `package demo
func F(n int) int {
${body}
}
`;
    const { src } = project(t, source, "bad.go");
    await assert.rejects(scan(src), /syntax error in bad\.go/, body);
  }
});
