import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import { project } from "./fixture.mjs";
import { sourceSnapshot, verifyFiles } from "../../cli/dependencies.mjs";

test("ESM dependency snapshots resolve file URLs, percent escapes and cache keys", async (t) => {
  const { base, src } = project(t, "", "source.mjs");
  const direct = join(base, "local.mjs"),
    encoded = join(base, "a #2.mjs");
  writeFileSync(direct, "export const rate=100;");
  writeFileSync(encoded, "export const n=2;");
  writeFileSync(
    src,
    `import {rate} from "` +
      pathToFileURL(direct).href +
      `";import {n} from "./a%20%232.mjs?v=3#local"; export const f=()=>rate+n;`,
  );
  const snapshot = await sourceSnapshot(src);
  assert.deepEqual(Object.keys(snapshot.files), [
    "a #2.mjs",
    "local.mjs",
    "source.mjs",
  ]);
  assert.deepEqual(snapshot.warnings, []);
  writeFileSync(encoded, "export const n=4;");
  assert.throws(() => verifyFiles(src, snapshot), /helper changed/);
});
