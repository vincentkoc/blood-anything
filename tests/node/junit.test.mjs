import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { junit } from "../../cli/junit.mjs";
import { reportCommands } from "../../cli/report.mjs";
import { scratch } from "../../cli/system.mjs";

test("JUnit emits nonempty groups and a separate property failure without exposing details", () => {
  const xml = junit({
    status: "FAIL",
    comparisons: [
      { group: "recorded", total: 3, matched: 3 },
      { group: "fresh", total: 2, matched: 1 },
      { group: "near", total: 0, matched: 0 },
    ],
    property_failure: true,
  });
  assert.match(xml, /tests="3" failures="2" errors="0"/);
  assert.equal((xml.match(/<testcase /g) ?? []).length, 3);
  assert.ok(!xml.includes('name="near"'));
});
test("invalid evidence creates a CI error case and never overwrites an existing file", () =>
  scratch((dir) => {
    const report = reportCommands.report[3],
      xml = join(dir, "gate.xml"),
      md = join(dir, "report.md");
    assert.equal(report([dir], { junit: xml, markdown: md }).status, "ERROR");
    assert.match(
      readFileSync(xml, "utf8"),
      /tests="1" failures="0" errors="1"/,
    );
    assert.match(readFileSync(md, "utf8"), /ERROR/);
    writeFileSync(xml, "keep");
    assert.throws(() => report([dir], { junit: xml }), /exist/);
    assert.equal(readFileSync(xml, "utf8"), "keep");
  }));
