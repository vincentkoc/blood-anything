import { writeFileSync } from "node:fs";

// Input is the small validated public summary, never a raw gate document.
export function junit(summary) {
  const cases = [];
  let failures = 0,
    errors = 0;
  if (summary.status === "ERROR") {
    errors++;
    cases.push(
      '<testcase classname="blood" name="evidence"><error message="Missing, stale or incomplete verification evidence"/></testcase>',
    );
  } else {
    for (const row of summary.comparisons) {
      if (!row.total) continue;
      const failed = row.total - row.matched;
      let inner = "";
      if (failed) {
        failures++;
        inner =
          '<failure message="' +
          failed +
          " of " +
          row.total +
          ' comparisons failed"/>';
      }
      cases.push(
        '<testcase classname="blood" name="' +
          row.group +
          '">' +
          inner +
          "</testcase>",
      );
    }
    if (summary.property_failure) {
      failures++;
      cases.push(
        '<testcase classname="blood" name="properties"><failure message="Sampled property failed"/></testcase>',
      );
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<testsuite name="blood-anything" tests="' +
      cases.length +
      '" failures="' +
      failures +
      '" errors="' +
      errors +
      '">',
    ...(summary.restricted_integers
      ? [
          '  <properties><property name="blood.integer_inputs" value="restricted"/></properties>',
        ]
      : []),
    ...cases.map((c) => "  " + c),
    "</testsuite>",
    "",
  ].join("\n");
}

export function saveNew(file, data) {
  writeFileSync(file, data, { flag: "wx", mode: 0o600 });
}
