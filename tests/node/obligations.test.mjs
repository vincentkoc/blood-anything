import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, renameSync } from "node:fs";
import { fixture } from "./fixture.mjs";
import { obligations } from "../../cli/obligations.mjs";
import { gate } from "../../cli/gate.mjs";
import { prepare } from "../../cli/workspace.mjs";

test("coverage requires the matching live source and exact gate, not just an export name", async (t) => {
  const { base, dir, src } = await fixture(t);
  writeFileSync(
    join(base, "other.mts"),
    "export const fee=(n:number):boolean=>n>=0; export const rate=2;",
  );
  writeFileSync(join(base, "unreadable.py"), "def f(");
  const inspect = () => obligations([base], { workspaces: base });
  let ledger = await inspect();
  assert.deepEqual(ledger.counts, {
    functions: 2,
    tested: 0,
    restricted_integers: 0,
    remaining: 2,
    unhandled_exports: 1,
    unreadable: 1,
    unresolved_imports: 0,
  });
  const passed = await gate(dir, { seed: 9, count: 5 });
  ledger = await inspect();
  assert.equal(ledger.counts.tested, 1);
  assert.equal(
    ledger.functions.find((row) => row.evidence).evidence.gate_id,
    passed.gate_id,
  );
  const second = join(base, "second");
  await prepare([src, "fee", second]);
  ledger = await inspect();
  assert.equal(ledger.counts.tested, 0);
  assert.equal(
    ledger.functions.find((row) => row.path === "source.mts").stage,
    "ambiguous",
  );
  renameSync(src, join(base, "moved.mts"));
  assert.equal((await inspect()).unmatched.length, 2);
});
