import { restrictedIntegers } from "./contract.mjs";
import { isDeepStrictEqual } from "node:util";
import { junit, saveNew } from "./junit.mjs";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { approved } from "./gate.mjs";
import { load } from "./workspace.mjs";
import { readJson, ensure } from "./system.mjs";
import { currentVerifier } from "./verifier.mjs";

const count = (n) => Number.isSafeInteger(n) && n >= 0;

// This allowlist is the whole public format. No exception text, project names,
// paths, opaque source hashes, rule labels, call data or command lines.
export function publicSummary(receipt) {
  const {
    mode,
    status,
    matched,
    total,
    groups,
    matched_by_group: hits,
  } = receipt;
  ensure(
    ["gate", "challenge", "fuzz"].includes(mode) &&
      ["PASS", "FAIL"].includes(status),
    "unknown result",
  );
  ensure(
    status !== "PASS" || mode === "gate",
    "supplemental result cannot provide approval",
  );
  const labels =
    mode === "gate"
      ? ["recorded", "fresh", "near", "regression"]
      : mode === "fuzz"
        ? ["recorded", "replayed", "fresh", "near"]
        : ["recorded", "challenge"];
  const rows = [];
  for (const key of labels) {
    if (key === "regression" && !Object.hasOwn(groups, key)) continue;
    ensure(
      count(groups[key]) && count(hits[key]) && hits[key] <= groups[key],
      "invalid group result",
    );
    rows.push({ group: key, matched: hits[key], total: groups[key] });
  }
  ensure(
    Object.keys(groups).length === rows.length &&
      Object.keys(hits).length === rows.length &&
      groups.recorded > 0 &&
      count(matched) &&
      count(total) &&
      rows.reduce((n, r) => n + r.total, 0) === total &&
      rows.reduce((n, r) => n + r.matched, 0) === matched,
    "inconsistent comparison totals",
  );
  const violation = Boolean(receipt.first_violation);
  ensure(
    (status === "PASS") === (matched === total && !violation) &&
      Boolean(receipt.first_mismatch) === matched < total,
    "inconsistent verdict",
  );
  const summary = {
    schema: 1,
    scope: "function",
    mode,
    status,
    matched,
    total,
    comparisons: rows,
    restricted_integers: restrictedIntegers(receipt.int_range),
    property_failure: violation,
  };
  if (mode === "gate") {
    const trapped =
      status === "FAIL" &&
      receipt.repeatable === null &&
      Boolean(receipt.first_trap) &&
      count(receipt.unrun);
    ensure(
      count(receipt.native_test_count) &&
        Array.isArray(receipt.properties) &&
        count(receipt.distinct) &&
        receipt.distinct > 0 &&
        receipt.distinct <= total &&
        (receipt.repeatable === true || trapped),
      "incomplete verification data",
    );
    Object.assign(summary, {
      distinct: receipt.distinct,
      native_tests: receipt.native_test_count,
      properties: receipt.properties.length,
      ...(trapped ? { unrun: receipt.unrun } : {}),
      coverage:
        receipt.domain_size === receipt.distinct ? "finite domain" : "sampled",
    });
  }
  return summary;
}

export function summarize(dir) {
  try {
    ensure(!existsSync(join(dir, ".writer")), "busy");
    const receipt = readJson(join(dir, "gate.json"));
    currentVerifier(receipt);
    if (receipt.status === "PASS") return publicSummary(approved(dir).report);
    const target = load(dir);
    ensure(
      isDeepStrictEqual(receipt.int_range, target.int_range),
      "inconsistent input range",
    );
    for (const [key, value] of Object.entries(target.hashes))
      ensure(receipt[key] === value, "stale");
    return publicSummary(receipt);
  } catch {
    return {
      schema: 1,
      scope: "function",
      status: "ERROR",
      error: "missing, stale or incomplete verification evidence",
    };
  }
}

export function markdown(summary) {
  const restriction = summary.restricted_integers
    ? " — restricted integer inputs"
    : "";
  const out = [
    "# Blood verification",
    "",
    "**" + summary.status + restriction + "**",
    "",
  ];
  if (summary.status === "ERROR")
    out.push("Missing, stale or incomplete verification evidence.");
  else {
    out.push(
      "Compared " +
        summary.matched +
        " of " +
        summary.total +
        " calls successfully.",
      "",
      "| Group | Matched | Total |",
      "| --- | ---: | ---: |",
    );
    for (const row of summary.comparisons)
      out.push(
        "| " + row.group + " | " + row.matched + " | " + row.total + " |",
      );
    if (summary.mode === "gate")
      out.push(
        "",
        (summary.coverage === "finite domain"
          ? "Covered the declared finite domain with "
          : "Sampled ") +
          summary.distinct +
          " distinct inputs, " +
          summary.native_tests +
          " native tests and " +
          summary.properties +
          " sampled properties.",
      );
    if (summary.property_failure) out.push("", "A sampled property failed.");
  }
  out.push(
    "",
    "This result covers function calls only. Application behavior and deployment require separate checks.",
    "",
  );
  return out.join("\n");
}

export const reportCommands = {
  report: [
    "DIR",
    "Summarize current function evidence without including call data",
    {
      junit: { type: "string", description: "Write a new JUnit XML report" },
      markdown: { type: "string", description: "Write a new Markdown summary" },
    },
    ([dir], flags = {}) => {
      const summary = summarize(dir);
      if (flags.junit) saveNew(flags.junit, junit(summary));
      if (flags.markdown) saveNew(flags.markdown, markdown(summary));
      return summary;
    },
  ],
};
