import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync, rmSync, cpSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { convertApp } from "../../cli/app/convert.mjs";
import { recordApp } from "../../cli/app/record.mjs";
import { checkApp } from "../../cli/app/main.mjs";
import { root, save } from "../../cli/system.mjs";

test("app convert compiles examples/shop with zero hand-written Blood and passes 8/8", async (t) => {
  const { base } = project(t);
  const srcDir = join(base, "shop");
  const outDir = join(base, "compiled");
  const appDir = join(base, "app-check");
  cpSync(join(root, "examples", "shop"), srcDir, { recursive: true });
  const result = await convertApp(join(srcDir, "entry.mjs"), outDir, {
    name: "checkout",
    cases: join(srcDir, "commands.json"),
  });
  assert.equal(result.status, "PASS");
  assert.equal(result.matched, 8);
  assert.equal(result.total, 8);
  assert.equal(result.modules.length, 2);
  rmSync(srcDir, { recursive: true });
  const direct = spawnSync(result.binary, ["🙂🙂🙂🙂"], { encoding: "utf8" });
  assert.equal(direct.status, 0);
  assert.equal(direct.stdout, "0\n");

  // Also confirm the generated workspace plugs directly into app record + gate.
  cpSync(join(root, "examples", "shop"), srcDir, { recursive: true });
  await recordApp(join(srcDir, "commands.json"), appDir);
  const gated = await checkApp(appDir, { package: outDir }, true);
  assert.equal(gated.status, "PASS");
  assert.equal(gated.matched, 8);
});

test("app convert translates chained 3-file imports with loops and mutable locals", async (t) => {
  const { base } = project(t);
  const srcDir = join(base, "multi");
  const outDir = join(base, "multi-out");
  cpSync(join(root, "examples", "shop"), srcDir, { recursive: true });
  rmSync(srcDir, { recursive: true });
  const { mkdirSync } = await import("node:fs");
  mkdirSync(srcDir);
  writeFileSync(
    join(srcDir, "math.mjs"),
    "export function step(x) { return x % 2 === 0 ? x : x * 2; }\n",
  );
  writeFileSync(
    join(srcDir, "pricing.mts"),
    `import { step } from "./math.mjs";
export function total(n: number): number {
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += step(i);
  }
  return acc;
}
`,
  );
  writeFileSync(
    join(srcDir, "entry.mjs"),
    `import { total } from "./pricing.mts";
const raw = process.argv[2] ?? "0";
console.log(total(Number(raw)));
`,
  );
  const manifest = join(srcDir, "cases.json");
  save(manifest, {
    kind: "cli",
    command: [process.execPath, "entry.mjs"],
    cases: [{ args: [] }, { args: ["1"] }, { args: ["4"] }, { args: ["7"] }],
  });
  const result = await convertApp(join(srcDir, "entry.mjs"), outDir, {
    name: "calc",
    cases: manifest,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
  assert.equal(result.matched, 4);
  assert.equal(result.modules.length, 2);
  const pricing = result.modules.find((m) => m.export === "total");
  assert.equal(pricing.deps.length, 1);
});

test("app convert rejects recursive cross-file imports loudly", async (t) => {
  const { base } = project(t);
  writeFileSync(
    join(base, "a.mjs"),
    'import { b } from "./b.mjs"; export function a(x) { return b(x); }\n',
  );
  writeFileSync(
    join(base, "b.mjs"),
    'import { a } from "./a.mjs"; export function b(x) { return a(x); }\n',
  );
  writeFileSync(
    join(base, "entry.mjs"),
    'import { a } from "./a.mjs"; console.log(a(1));\n',
  );
  await assert.rejects(
    convertApp(join(base, "entry.mjs"), join(base, "out")),
    /recursive cross-file call/,
  );
});

test("app convert handles JS stdin, stderr, and exit status byte-for-byte", async (t) => {
  const { base } = project(t);
  writeFileSync(
    join(base, "entry.mjs"),
    `import { readFileSync } from "node:fs";
const input = readFileSync(0, "utf8");
if (input === "") {
  process.stderr.write("empty\\n");
  process.exit(3);
}
console.log(input);
`,
  );
  const manifest = join(base, "cases.json");
  save(manifest, {
    kind: "cli",
    command: [process.execPath, "entry.mjs"],
    cases: [{ stdin: "" }, { stdin: "hello" }],
  });
  const result = await convertApp(join(base, "entry.mjs"), join(base, "out"), {
    name: "echoer",
    cases: manifest,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
  assert.equal(result.matched, 2);
});

test("app convert translates a multi-file Python CLI app with argv, stdin, stderr, and exit", async (t) => {
  const { base } = project(t);
  writeFileSync(
    join(base, "rules.py"),
    `def score(text: str, bonus: int) -> int:
    total = bonus
    for i in range(0, len(text)):
        total += 1
    return total
`,
  );
  writeFileSync(
    join(base, "entry.py"),
    `import sys
from rules import score
raw = sys.argv[1] if len(sys.argv) > 1 else "0"
data = sys.stdin.read()
if data == "":
    sys.stderr.write("missing\\n")
    sys.exit(2)
print(score(data, int(raw)))
`,
  );
  const manifest = join(base, "cases.json");
  save(manifest, {
    kind: "cli",
    command: ["python3", "entry.py"],
    cases: [
      { args: ["5"], stdin: "" },
      { args: ["5"], stdin: "abc" },
      { args: ["0"], stdin: "🙂🙂" },
    ],
  });
  const result = await convertApp(join(base, "entry.py"), join(base, "out"), {
    name: "pyapp",
    cases: manifest,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
  assert.equal(result.matched, 3);
});
