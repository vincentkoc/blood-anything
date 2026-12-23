import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, statSync, existsSync } from "node:fs";
import { captureCases } from "../../cli/capture.mjs";
import { project } from "./fixture.mjs";
import { readRows } from "../../cli/workspace.mjs";
import { root } from "../../cli/system.mjs";

for (const ext of ["mjs", "py"]) {
  test(
    "capture a reviewed " +
      ext +
      " input file independent of a port or compiler",
    async (t) => {
      const { base } = project(t);
      const dest = join(base, "cases.json");
      const args = [
        join(root, "examples/pricing." + ext),
        "shipping",
        join(root, "examples/exercise." + ext),
        dest,
      ];
      const result = await captureCases(args);
      assert.equal(result.status, "CAPTURED");
      assert.equal(result.calls, 3);
      assert.equal(result.distinct, 3);
      assert.deepEqual(readRows(dest), [
        [4999, false],
        [7500, false],
        [0, true],
      ]);
      assert.equal(statSync(dest).mode & 0o077, 0);
      assert.ok(!JSON.stringify(result).includes("4999"));
      await assert.rejects(captureCases(args), /new cases/);
    },
  );
}

test("a changed runtime answer prevents publication of the requested input file", async (t) => {
  const { src, base } = project(
    t,
    "export function fee(n){return globalThis.special?n+1:n}",
    "fees.mjs",
  );
  const script = join(base, "workload.mjs"),
    dest = join(base, "cases.json");
  writeFileSync(
    script,
    'import {fee} from "./fees.mjs";globalThis.special=true;fee(3);',
  );
  await assert.rejects(captureCases([src, "fee", script, dest]), /fresh run/);
  assert.equal(existsSync(dest), false);
});
