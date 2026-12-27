import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { prepare, record } from "../../cli/workspace.mjs";
import { repair } from "../../cli/repair.mjs";

test("repair feeds gate mismatch diagnostics to --cmd and stops on PASS", async (t) => {
  const { base, src, dir } = project(
    t,
    "export function fee(subtotal: number, member: boolean): number { return member || subtotal >= 5000 ? 0 : 795; }\n",
    "pricing.mts",
  );
  const cases = join(base, "cases.json");
  writeFileSync(
    cases,
    JSON.stringify([
      [4999, false],
      [5001, false],
      [0, true],
    ]),
  );
  const wrong = join(base, "wrong.blood");
  writeFileSync(
    wrong,
    "pub fn port(a0: i64, a1: bool) -> i64 { if a1 || a0 > 5000 { 0 } else { 795 } }\n",
  );
  await prepare([src, "fee", dir], { cases, port: wrong });
  await record(dir);

  const fixer = join(base, "fix.mjs");
  writeFileSync(
    fixer,
    `import { readFileSync, writeFileSync } from "node:fs";
const packet = JSON.parse(readFileSync(process.env.BLOOD_REPAIR_PACKET, "utf8"));
if (packet.status !== "FAIL" || !packet.first_mismatch) process.exit(2);
const code = readFileSync(process.env.BLOOD_REPAIR_PORT, "utf8");
writeFileSync(process.env.BLOOD_REPAIR_PORT, code.replace("> 5000", ">= 5000"));
`,
  );
  const result = await repair([dir], {
    cmd: `"${process.execPath}" "${fixer}"`,
    "max-rounds": "3",
    seed: "42",
    count: "20",
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
  assert.equal(result.rounds, 2);
  assert.equal(result.history[0].status, "FAIL");
  assert.equal(result.history[1].status, "PASS");
  assert.match(readFileSync(join(dir, "port.blood"), "utf8"), />= 5000/);
});

test("repair stops cleanly at --max-rounds when the port stays broken", async (t) => {
  const { base, src, dir } = project(
    t,
    "export function fee(n: number): number { return n >= 0 ? 1 : 0; }\n",
    "pos.mts",
  );
  const wrong = join(base, "wrong.blood");
  writeFileSync(wrong, "pub fn port(a0: i64) -> i64 { 99 }\n");
  await prepare([src, "fee", dir], { port: wrong });
  await record(dir);
  const result = await repair([dir], {
    cmd: "true",
    "max-rounds": "2",
    seed: "1",
    count: "5",
  });
  assert.equal(result.status, "FAIL");
  assert.equal(result.rounds, 2);
  assert.equal(result.history.length, 2);
});
