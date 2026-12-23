import { projectDemo, projectExamples } from "./demo-projects.mjs";
import { setup } from "./setup.mjs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { prepareDemo, languages } from "./demo-files.mjs";
import { ensure, run } from "./system.mjs";
import { convert } from "./convert.mjs";
import { canary } from "./canary.mjs";
import { bundle } from "./deliver.mjs";
import { library } from "./library.mjs";

export function boundaryFailure(gate) {
  const row = gate.first_mismatch;
  ensure(
    gate.status === "FAIL" &&
      gate.total === 103 &&
      gate.matched === 102 &&
      gate.matched_by_group?.recorded === 3 &&
      row?.group === "near" &&
      isDeepStrictEqual(row.args, [5000, false]) &&
      row.expected === 0 &&
      row.actual === 795,
    "the deliberately wrong port did not fail at the shipping boundary",
  );
  return row;
}

export async function demo([dir], flags = {}) {
  const result = await walkthrough(dir, flags);
  if (flags["with-skill"]) {
    setup([dir]);
    result.skill = ".agents/skills/blood-anything";
  }
  return result;
}

async function walkthrough(dir, flags) {
  if (flags.example !== undefined && flags.example !== "shipping")
    return projectDemo(dir, flags);
  const info = { ...prepareDemo(dir, flags.language), example: "shipping" };
  if (flags["prepare-only"]) return info;
  const path = (name) => join(dir, name);
  const args = [path(info.source), info.name];
  const options = { cases: path("cases.json"), seed: 42 };
  const broken = await convert([...args, path("broken")], {
    ...options,
    port: path("wrong.blood"),
  });
  const counterexample = boundaryFailure(broken);
  const work = path("work");
  const gate = await convert([...args, work], {
    ...options,
    tests: path("port_tests.blood"),
    props: path("properties.json"),
  });
  ensure(
    gate.status === "PASS" &&
      gate.translation === "automatic" &&
      gate.total === 103 &&
      gate.matched === gate.total &&
      gate.native_test_count === 1 &&
      gate.properties.length === 2,
    "expected 103 matches, one native test and two properties. Inspect work/gate.json",
  );
  const control = canary([work]);
  ensure(
    control.status === "PASS" && control.rejected === gate.total,
    "the comparator accepted an altered answer",
  );
  const pkg = library(work, path("fees"), "fees");
  const client = bundle(work, path("client"));
  ensure(
    pkg.gate_id === gate.gate_id &&
      client.gate_id === gate.gate_id &&
      pkg.consumer_matches === gate.total,
    "exports must match the shipping gate",
  );
  ensure(
    run(process.execPath, ["check.mjs"], { cwd: dir, quiet: true })
      .toString()
      .trim() === "Shipping boundary verified.",
    "standalone caller did not confirm the shipping boundary",
  );
  return {
    ...info,
    status: "PASS",
    counterexample,
    recorded: broken.matched_by_group.recorded,
    gate_id: gate.gate_id,
    matched: gate.matched,
    tests: gate.native_test_count,
    properties: gate.properties.length,
    rejected: control.rejected,
    consumer_matches: pkg.consumer_matches,
    exports: ["fees", "client"],
  };
}

export function renderDemo(report) {
  return [
    report.language + " demo  " + report.status + "  " + report.directory,
    ...(report.result
      ? [report.result]
      : report.status === "PASS"
        ? [
            "Wrong port matched " +
              report.recorded +
              " examples, then failed at [5000,false] (expected 0, got 795).",
            "Generated port matched " +
              report.matched +
              " calls, passed " +
              report.tests +
              " native test and " +
              report.properties +
              " properties.",
            "Rejected " +
              report.rejected +
              " altered answers. Checked the Blood library and standalone Node client.",
          ]
        : ["Prepared files only. No source or compiler ran."]),
    ...(report.skill
      ? ["Copied skill into " + join(report.directory, report.skill)]
      : []),
    "Read " + join(report.directory, "README.md") + " for the commands.",
  ].join("\n");
}

export const demoCommands = {
  demo: [
    "NEW_DIR",
    "Run an installed example and verify the result with native consumers",
    {
      example: {
        type: "string",
        description: "shipping (default), " + projectExamples.join(", "),
      },
      language: {
        type: "string",
        description: languages.join(", ") + " (default javascript)",
      },
      "with-skill": {
        type: "boolean",
        description: "Copy the bundled agent skill into this project only",
      },
      "prepare-only": {
        type: "boolean",
        description: "Write examples and instructions without executing them",
      },
    },
    demo,
  ],
};
