import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, existsSync } from "node:fs";
import { project } from "./fixture.mjs";
import { prepare, record, load } from "../../cli/workspace.mjs";
import { convert } from "../../cli/convert.mjs";
import { approved } from "../../cli/gate.mjs";

test("a JS workload infers types, replays repeated calls and pins the fixture module", async (t) => {
  const { base, dir, src } = project(
    t,
    "export const fee=s=>s.length",
    "fees.mjs",
  );
  const exercise = join(base, "run.mts"),
    data = join(base, "fixture.mjs");
  writeFileSync(data, 'export const samples=["a🙂","","a🙂"];');
  writeFileSync(
    exercise,
    'import {fee} from "./fees.mjs"; import {samples} from "./fixture.mjs"; for(const s of samples)fee(s);',
  );
  const result = await convert([src, "fee", dir], {
    "from-tests": exercise,
    seed: 32,
    count: 8,
  });
  assert.equal(result.status, "PASS");
  assert.deepEqual(load(dir).expected, [3, 0, 3]);
  assert.deepEqual(load(dir).rows, [["a🙂"], [""], ["a🙂"]]);
  writeFileSync(data, "export const samples=[];");
  assert.throws(() => approved(dir), /helper changed/);
});

test("a changed Python workload helper blocks the recording before any baseline exists", async (t) => {
  const { base, src, dir } = project(
    t,
    "def fee(n:int)->int: return n",
    "fee.py",
  );
  const script = join(base, "run.py"),
    data = join(base, "fixture.py");
  writeFileSync(data, "samples=[1,2]");
  writeFileSync(
    script,
    "from fee import fee\nfrom fixture import samples\nfor n in samples:fee(n)",
  );
  const { trace } = await prepare([src, "fee", dir], {
    "from-tests": script,
    draft: true,
  });
  writeFileSync(data, "samples=[3]");
  await assert.rejects(record(dir, trace), /helper changed/);
  assert.ok(!existsSync(join(dir, "record.json")));
});
