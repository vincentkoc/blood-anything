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
