import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { project, fixture } from "./fixture.mjs";
import { summary, pageBytes } from "../../cli/agent/summary.mjs";
import { gate } from "../../cli/gate.mjs";

test("summary pages remain bounded and never import modules or show source and raw diagnostics", async (t) => {
  const { base } = project(
    t,
    "throw Error('secret-payload');\n" +
      Array.from(
        { length: 91 },
        (_, i) =>
          "export function f" +
          i +
          "x".repeat(200) +
          "(n:number):number{return n}",
      ).join("\n"),
  );
  writeFileSync(join(base, "invalid.mjs"), "export const secretPayload=[");
  writeFileSync(join(base, "helper.mjs"), "export const constant=4;");
  let offset = 0;
  const seen = new Set();
  while (offset !== null) {
    const result = await summary([base], { offset, limit: 50 });
    assert.equal(result.total, 91);
    const text = JSON.stringify(result);
    assert.ok(Buffer.byteLength(text) <= pageBytes);
    assert.ok(
      !text.includes(base) &&
        !text.includes("secret-payload") &&
        !text.includes("secretPayload"),
    );
    assert.ok(result.rows.length > 0 && result.rows.length <= 50);
    for (const row of result.rows) {
      assert.equal(row.abbreviated, true);
      seen.add(row.id);
    }
    offset = result.next_offset;
  }
  assert.equal(seen.size, 91);
  const issues = await summary([base], { view: "issues" });
  assert.deepEqual(
    issues.rows.map((r) => r.kind),
    ["unreadable", "unhandled_export"],
  );
  for (const flags of [{ limit: 0 }, { offset: -1 }, { view: "bogus" }])
    await assert.rejects(summary([base], flags));
});

test("open pages exclude checked rows and omit private workspaces, answers and gate receipts", async (t) => {
  const { base, dir } = await fixture(t);
  const pass = await gate(dir, { seed: 41, count: 2 });
  const result = await summary([base], { workspaces: base });
  assert.equal(result.rows[0].checked_calls, pass.matched);
  assert.equal(result.stages.passed, 1);
  assert.ok(!JSON.stringify(result).includes(pass.gate_id));
  assert.ok(!JSON.stringify(result).includes(dir));
  assert.equal(
    (await summary([base], { workspaces: base, view: "open" })).total,
    0,
  );
});
