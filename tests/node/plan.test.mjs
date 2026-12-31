import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { inspectFile, plan } from "../../cli/plan.mjs";
import { project } from "./fixture.mjs";
import { prepare, record } from "../../cli/workspace.mjs";

test("manual, automatic and disallowed plans agree with the conversion reader", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "blood-plan-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const src = join(dir, "module.mts");
  writeFileSync(
    src,
    `import {writeFileSync} from 'node:fs';
writeFileSync('side-effect','ran');
export const ok = (s:string):boolean => s.length > 4;
export function custom(s:string):string { return s.toUpperCase() }
export function needs(s) {return s;}
export async function later(n:number):Promise<number> {return n;}
`,
  );
  const info = await plan([dir]);
  assert.deepEqual(info.counts, {
    automatic: 1,
    manual: 1,
    needs_types: 1,
    outside_contract: 1,
  });
  for (const entry of info.entries) {
    if (entry.decision === "outside_contract")
      await assert.rejects(inspectFile(src, entry.name), /async/);
    else
      assert.equal(
        (await inspectFile(src, entry.name)).decision,
        entry.decision,
      );
  }
  assert.equal(
    (await plan([src], { function: "needs", types: "str->str" })).counts
      .automatic,
    1,
  );
  assert.equal(existsSync(join(dir, "side-effect")), false);
});

test("plan lists Python class methods as outside the contract", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "blood-plan-methods-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const src = join(dir, "module.py");
  writeFileSync(
    src,
    `def helper(n: int) -> int:
    return n + 1

class Census:
    def total(self, rows):
        return len(rows)

    @property
    def label(self):
        return "census"
`,
  );
  const info = await plan([src]);
  const methods = info.entries.filter((e) => e.risks?.includes("class method"));
  assert.deepEqual(
    methods.map((e) => [e.name, e.decision]),
    [
      ["Census.total", "outside_contract"],
      ["Census.label", "outside_contract"],
    ],
  );
  assert.match(methods[0].reason, /class method/);
  assert.equal(info.counts.outside_contract, 2);
  assert.equal(
    info.entries.some((e) => e.name === "helper"),
    true,
  );
});

test("plan lists Python methods defined in class-body control flow", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "blood-plan-methods-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const src = join(dir, "module.py");
  writeFileSync(
    src,
    `import sys

try:
    class Optional:
        def load(self):
            return 1
except ImportError:
    pass

def factory():
    class Hidden:
        def run(self):
            return 1
    return Hidden

class Native:
    if sys.platform == "win32":
        def path(self):
            return "C:/"
    try:
        @staticmethod
        def ready():
            return True
    except ImportError:
        pass

    class Inner:
        pass

    def outer(self):
        def local():
            return 1
        return local()
`,
  );
  const info = await plan([src]);
  assert.deepEqual(
    info.entries
      .filter((e) => e.risks?.includes("class method"))
      .map((e) => e.name),
    ["Optional.load", "Native.path", "Native.ready", "Native.outer"],
  );
});

test("TypeScript string literal union results accept the string wire signature", async (t) => {
  const { src, dir } = project(
    t,
    `export const fee = (s: string): "one" | "two" | 'three' => s === "a" ? "one" : "two";`,
  );
  assert.equal((await inspectFile(src, "fee")).shape.result, "str");
  await assert.rejects(
    inspectFile(src, "fee", "str->bool"),
    /differs from source result/,
  );
  await prepare([src, "fee", dir], { types: "str->str" });
  assert.equal((await record(dir)).status, "RECORDED");
  writeFileSync(src, 'export const fee = (s: string): "one" | false => false;');
  await assert.rejects(inspectFile(src, "fee", "str->str"), /"one" \| false/);
});
