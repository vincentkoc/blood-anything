import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  writeFileSync,
  rmSync,
  mkdirSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { sourceSnapshot, verifyFiles } from "../../cli/dependencies.mjs";
import { prepare } from "../../cli/workspace.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "blood-deps-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return (name, text) => {
    const file = join(root, name);
    if (text !== undefined) writeFileSync(file, text);
    return file;
  };
}

test("local import cycles terminate, type-only imports do not create runtime edges", async (t) => {
  const put = fixture(t);
  const file = put(
    "a.mts",
    `import type {T} from './type.mts'; import {add} from './b.mts'; export const f = (n:number):number => add(n);`,
  );
  put("b.mts", `export {add} from './c.mts'`);
  put("c.mts", `import './a.mts'; export const add = (n:number) => n+1;`);
  const snap = await sourceSnapshot(file);
  assert.deepEqual(Object.keys(snap.files), ["a.mts", "b.mts", "c.mts"]);
  verifyFiles(file, snap);
  put("c.mts", "export const add = n => n");
  assert.throws(() => verifyFiles(file, snap), /helper changed/);
  rmSync(put("c.mts"));
  await assert.rejects(sourceSnapshot(file), /unresolved/);
  symlinkSync(file, put("c.mts"));
  await assert.rejects(sourceSnapshot(file), /symlink/);
});

test("Python package initializers and Ruby relative helpers are pinned", async (t) => {
  const put = fixture(t);
  mkdirSync(put("pkg"));
  put("pkg/__init__.py", "# package");
  put("pkg/helper.py", "def calc(v):return v");
  const file = put(
    "pkg/main.py",
    "from .helper import calc\ndef f(s):return calc(s)",
  );
  assert.deepEqual(Object.keys((await sourceSnapshot(file)).files), [
    "__init__.py",
    "helper.py",
    "main.py",
  ]);
  const rb = put("fee.rb", 'require_relative "price"\ndef f(n)\nprice(n)\nend');
  put("price.rb", "def price(n)\nn\nend");
  assert.deepEqual(Object.keys((await sourceSnapshot(rb)).files), [
    "fee.rb",
    "price.rb",
  ]);
});

test("bridge locates transitive ESM imports missing the full file name", async (t) => {
  const put = fixture(t);
  const top = put(
    "main.mts",
    "export { f } from './mid.mts'; export const g = (n: number): number => n;",
  );
  put("mid.mts", "export { f } from './leaf';");
  put("leaf.mts", "export const f = (n: number): number => n + 1;");
  const args = [top, "g", put("work")];
  await assert.rejects(
    prepare(args),
    /mid\.mts:1: Node ESM requires the full file name for "\.\/leaf"/,
  );
  put("mid.mts", "export { f } from './leaf.mts';");
  assert.equal((await prepare(args)).report.status, "BRIDGED");
});
