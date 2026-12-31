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

test("Go allocation fallback rejects missing commas in other declarations", async (t) => {
  const source =
    "package demo\nvar p = new(1 + 2)\nfunc Broken() { println(1\n) }\nfunc F() {}\n";
  const { src } = project(t, source, "bad.go");
  await assert.rejects(scan(src), /syntax error in bad\.go/);

  const valid =
    "package demo\nvar p = new(1 + 2)\nfunc Fixed() { println(1,\n) }\nfunc F() {}\n";
  await parseText("go", valid, ({ root }) => {
    assert.deepEqual(
      root
        .descendantsOfType("function_declaration")
        .map((f) => f.childForFieldName("name").text),
      ["Fixed", "F"],
    );
  });
});

test("Go allocation fallback preserves valid multiline declarations", async () => {
  const source =
    'package demo\n\nimport (\n\t"fmt"\n\t"strings"\n)\n\nconst (\n\tA = iota\n\tB\n)\n\ntype Shape interface {\n\tArea() float64\n\tfmt.Stringer\n}\n\ntype Box struct {\n\tW, H int\n\tTags []string\n}\n\nvar (\n\tcounter = new(int)\n\tlimit   = 10\n)\n\nfunc (b *Box) Grow(n int) *Box {\n\tb.W++\n\tb.H += n\n\treturn b\n}\n\nfunc Run(xs []int, n int) (total int, err error) {\n\tdefer func() {\n\t\tif r := recover(); r != nil {\n\t\t\terr = fmt.Errorf("%v", r)\n\t\t}\n\t}()\n\tp := new(n + 1)\n\tm := map[string]int{\n\t\t"a": 1,\n\t\t"b": 2,\n\t}\n\ttype local struct {\n\t\ta int\n\t\tb string\n\t}\n\tvar (\n\t\tx = 1\n\t\ty int\n\t)\n\t_ = local{a: x, b: "y"}\n\t_ = y\nloop:\n\tfor i, v := range xs {\n\t\tswitch {\n\t\tcase v < 0:\n\t\t\tcontinue loop\n\t\tcase v > limit:\n\t\t\tbreak loop\n\t\tdefault:\n\t\t\ttotal += v * i\n\t\t}\n\t}\n\tch := make(chan int, 1)\n\tgo func() {\n\t\tch <- *p\n\t}()\n\tselect {\n\tcase v := <-ch:\n\t\ttotal += v\n\tdefault:\n\t}\n\ts := strings.\n\t\tTrimSpace(" x ")\n\ttotal += len(s) +\n\t\tm["a"]\n\tif total > 100 {\n\t\treturn total, nil\n\t} else if total < 0 {\n\t\tgoto done\n\t}\n\t_ = func(a,\n\t\tb int,\n\t) int {\n\t\treturn a + b\n\t}\ndone:\n\treturn total, nil\n}\n\nfunc Twice(n int) int { return 2 * n }\n';
  await parseText("go", source, ({ root }) => {
    assert.equal(root.text, source);
  });
});

test("Go allocation fallback preserves implicit semicolons in switch headers", async () => {
  const source =
    "package demo\nfunc A(ch chan bool) int {\n\tswitch <-ch\n\t{\n\tcase true:\n\t\treturn 1\n\t}\n\treturn 0\n}\nfunc F(n int) int { return *new(n + 1) }\n";
  await parseText("go", source, ({ root }) => {
    assert.equal(root.text, source);
    assert.equal(root.descendantsOfType("function_declaration").length, 2);
  });
});

test("Go allocation fallback rejects newlines before invalid switch bodies", async (t) => {
  for (const source of [
    "package demo\nfunc A() {\n\tswitch p := new(1 + 2); any(p).(type)\n\t{\n\tdefault:\n\t}\n}\n",
    "package demo\nfunc A(x int) {\n\tswitch x = 1; x\n\t{\n\tdefault:\n\t}\n}\nfunc F(n int) int { return *new(n + 1) }\n",
  ]) {
    const { src } = project(t, source, "bad.go");
    await assert.rejects(scan(src), /syntax error in bad\.go/, source);
  }
});
