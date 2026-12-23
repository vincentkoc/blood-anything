import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { save } from "../../cli/system.mjs";
import { batch, current } from "../../cli/batch.mjs";
import { readManifest } from "../../cli/manifest.mjs";
import { project } from "./fixture.mjs";

test("an ESM workload batch previews without launch and cannot silently reuse changed fixtures", async (t) => {
  const { base, dir } = project(t, "export const fee=n=>n>0", "fees.mjs");
  const marker = join(base, "launched");
  const file = join(base, "manifest.json"),
    data = join(base, "inputs.mjs");
  writeFileSync(data, "export const nums=[1,0,-1];");
  writeFileSync(
    join(base, "run.mts"),
    'import {fee} from "./fees.mjs";import {nums} from "./inputs.mjs";import {writeFileSync} from "node:fs";writeFileSync(new URL("./launched",import.meta.url),"yes");for(const n of nums)fee(n)',
  );
  const spec = {
    id: "fees",
    source: "fees.mjs",
    function: "fee",
    from_tests: "run.mts",
    seed: 1,
    count: 3,
  };
  save(file, { schema: 1, units: [spec] });
  const preview = await batch([file], { "dry-run": true });
  assert.equal(preview.status, "PREVIEW");
  assert.ok(!existsSync(marker));
  const plan = await readManifest(file);
  const first = await batch([file, dir]);
  assert.equal(first.status, "PASS");
  assert.ok(existsSync(marker));
  assert.equal(
    (await batch([file, dir], { resume: true })).units[0].action,
    "reused",
  );
  writeFileSync(data, "export const nums=[15];");
  await assert.rejects(current(plan.units[0]), /workload dependencies/);
  await assert.rejects(batch([file, dir], { resume: true }), /inputs changed/);
});

test("cross-runtime workload requests stop during static batch preflight", async (t) => {
  const { base } = project(t);
  const file = join(base, "manifest.json");
  writeFileSync(join(base, "wrong.py"), "raise AssertionError()");
  save(file, {
    schema: 1,
    units: [
      {
        id: "x",
        source: "source.mts",
        function: "fee",
        from_tests: "wrong.py",
      },
    ],
  });
  await assert.rejects(readManifest(file), /source runtime/);
});
