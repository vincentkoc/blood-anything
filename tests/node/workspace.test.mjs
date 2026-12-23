import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  prepare,
  record,
  load,
  locked,
  readRows,
} from "../../cli/workspace.mjs";

function workspace(t) {
  const base = mkdtempSync(join(tmpdir(), "blood-work-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const src = join(base, "source.mts"),
    dir = join(base, "work");
  writeFileSync(src, "export const fee=(n:number):number => n");
  return { base, src, dir };
}

test("workspace planning never imports modules, and static admission matches record", async (t) => {
  const { src, dir } = workspace(t);
  writeFileSync(
    src,
    'throw Error("must not load"); export const fee=(n:number):number => n',
  );
  const { report } = await prepare([src, "fee", dir], {
    draft: true,
    "int-range": "-2..5",
  });
  assert.equal(report.translation, "automatic");
  assert.equal(existsSync(join(dir, "record.json")), false);
  await assert.rejects(record(dir), /must not load/);
  assert.equal(existsSync(join(dir, "record.json")), false);
  assert.equal(existsSync(join(dir, ".writer")), false);
  await assert.rejects(prepare([src, "fee", dir]), /already exists/);
});

test("missing fingerprints, mutated imports and edited recordings are never approved", async (t) => {
  const { src, dir, base } = workspace(t);
  const helper = join(base, "helper.mts");
  writeFileSync(helper, "export const price = 3;");
  writeFileSync(
    src,
    "import {price} from './helper.mts'; export function fee(n:number):number {return price}",
  );
  await prepare([src, "fee", dir]);
  await record(dir);
  assert.equal(load(dir).expected[0], 3);
  writeFileSync(helper, "export const price = 3; // drift");
  assert.throws(() => load(dir), /helper changed/);
  writeFileSync(helper, "export const price = 3;");
  for (const file of [
    "baseline.json",
    "record.json",
    "bridge.json",
    "cases.json",
  ]) {
    const path = join(dir, file),
      data = readFileSync(path);
    rmSync(path);
    assert.throws(() => load(dir));
    writeFileSync(path, data);
  }
  const path = join(dir, "record.json");
  writeFileSync(
    path,
    readFileSync(path, "utf8").replace('"expected"', '"wrong"'),
  );
  assert.throws(() => load(dir), /after capture/);
});

test("single writer, no float coercion or silent negative zero", async (t) => {
  const { src, dir, base } = workspace(t);
  await prepare([src, "fee", dir], {});
  await locked(dir, async () => {
    await assert.rejects(record(dir), /already has a writer/);
  });
  await record(dir);
  await assert.rejects(record(dir), /already recorded/);
  for (const text of ["[[1.0]]", "[[2e-1]]", "[[-0]]"]) {
    const file = join(base, "input.json");
    writeFileSync(file, text);
    assert.throws(() => readRows(file));
  }
});
