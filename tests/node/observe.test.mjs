import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { root, scratch } from "../../cli/system.mjs";
import { observe, workload, runtimeVersion } from "../../cli/observe.mjs";
import { languageFor } from "../../cli/syntax.mjs";

for (const ext of ["mjs", "mts", "py", "go", "rb"]) {
  test("original invocation and tool identity for " + ext, () => {
    const path = join(root, "examples/pricing." + ext);
    assert.ok(runtimeVersion(languageFor(path)));
    assert.deepEqual(
      observe(path, ext === "go" ? "Shipping" : "shipping", [
        [4999, false],
        [5000, false],
        [0, true],
      ]),
      [795, 0, 0],
    );
  });
}

test("process success, wrong value types, noise, and mutation never stand in for a call", () => {
  scratch((dir) => {
    for (const [ext, code, reason] of [
      ["mjs", "process.exit(0)", /observation output/],
      ["mjs", "export const f = n=>-0", /scalar/],
      [
        "mjs",
        "export const f = n=>{console.log(1);return n}",
        /observation output/,
      ],
      [
        "py",
        "import sys\ndef f(n): print(n, file=sys.stderr); return n",
        /stderr/,
      ],
      ["py", "def f(n): raise ValueError()", /exited/],
      ["rb", "def f(x); x.replace('u'); 3; end", /input mutation/],
      ["go", 'package p\nfunc f(n string) int { panic("oops") }', /exited/],
    ]) {
      const path = join(dir, "fail." + ext);
      writeFileSync(path, code);
      assert.throws(() => observe(path, "f", [["z"]]), reason);
    }
  });
});

test("capture real Python calls and reject empty or unrelated scripts", () => {
  const data = workload(
    join(root, "examples/exercise.py"),
    join(root, "examples/pricing.py"),
    "shipping",
  );
  assert.deepEqual(data.expected, [795, 0, 0]);
  assert.equal(data.rows.length, 3);
  assert.throws(
    () =>
      workload(
        join(root, "examples/exercise.py"),
        join(root, "examples/pricing.py"),
        "other",
      ),
    /complete calls/,
  );
});

test("Node records typeless TypeScript but still reports stderr from the original", () => {
  scratch((dir) => {
    const path = join(dir, "source.ts");
    writeFileSync(join(dir, "package.json"), "{}");
    writeFileSync(path, "export const f = (n: number): number => n + 1;");
    assert.deepEqual(observe(path, "f", [[1], [2]]), [2, 3]);
    writeFileSync(
      path,
      'export function f(n: number): number { console.error("observed noise"); return n; }',
    );
    assert.throws(
      () => observe(path, "f", [[1]]),
      /unexpected stderr.*observed noise/,
    );
  });
});
