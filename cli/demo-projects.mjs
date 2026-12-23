import { join } from "node:path";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { batch } from "./batch.mjs";
import { call } from "./deliver.mjs";
import { approved } from "./gate.mjs";
import { library } from "./library.mjs";
import { ensure, newDirectory, root, write } from "./system.mjs";

async function inventory(dir, work) {
  const reserve = join(work, "reserve");
  const { report, calls, expected } = approved(reserve);
  ensure(
    report.total === 108 &&
      report.native_test_count === 2 &&
      report.properties.length === 5,
    "expected 108 calls, two tests and five stock rules",
  );
  const available = call(join(work, "availability"), calls);
  const reasons = call(join(work, "reason"), calls);
  ensure(
    isDeepStrictEqual(
      available,
      expected.map((row) => Object.hasOwn(row, "ok")),
    ) &&
      isDeepStrictEqual(
        reasons,
        expected.map((row) => row.err ?? "reserved"),
      ),
    "inventory projections disagree with reservation outcomes",
  );
  const exported = library(reserve, join(dir, "stock"), "stock");
  ensure(
    exported.gate_id === report.gate_id &&
      exported.consumer_matches === report.total,
    "independent stock consumer did not replay the reservation gate",
  );
  return {
    shared_calls: report.total,
    consumer_matches: exported.consumer_matches,
    exports: ["stock"],
    result:
      "All three functions agreed on 108 calls. Checked the stock library in an independent Blood program.",
  };
}

const examples = {
  inventory: {
    path: "rust/inventory",
    language: "rust",
    files: [
      "reserve.rs",
      "cases.json",
      "rules.json",
      "tests.blood",
      "manifest.json",
    ],
    instructions: [
      "# Preserve the first failure",
      "",
      "The Rust program checks stock, quantity, availability and quota in order. On [-1,0,false] the missing stock error takes priority. Try [20,11,false] and [20,11,true] to exercise the quota.",
      "",
      "```sh",
      "blood-anything batch source/manifest.json work",
      "blood-anything call work/reserve source/cases.json --json",
      "blood-anything call work/availability source/cases.json --json",
      "blood-anything call work/reason source/cases.json --json",
      "blood-anything library work/reserve stock --name stock",
      "```",
    ],
    run: inventory,
  },
};
export const projectExamples = Object.freeze(Object.keys(examples));

export async function projectDemo(dir, flags) {
  const id = flags.example;
  ensure(
    Object.hasOwn(examples, id),
    "choose shipping or " + projectExamples.join(", "),
  );
  ensure(
    flags.language === undefined,
    "--language is for the shipping demo only",
  );
  const scenario = examples[id];
  const source = join(dir, "source");
  const files = scenario.files.map((name) => [
    name,
    readFileSync(join(root, "examples", scenario.path, name)),
  ]);
  newDirectory(dir);
  newDirectory(source);
  for (const [name, data] of files) write(join(source, name), data);
  write(join(dir, ".gitignore"), "/*\n!/source/\n!/README.md\n!/.gitignore\n");
  write(
    join(dir, "README.md"),
    [
      ...scenario.instructions,
      "",
      "Run these commands here after preparing the files. The full demo already runs the builds and exports. Repeat them in a fresh directory using `blood-anything demo NEW_DIR --example " +
        id +
        " --prepare-only`.",
      "",
      "Keep the generated workspaces private. Use trusted code only.",
      "",
    ].join("\n"),
  );
  const info = {
    mode: "demo",
    example: id,
    directory: dir,
    language: scenario.language,
    files: [
      ".gitignore",
      "README.md",
      ...scenario.files.map((p) => join("source", p)),
    ],
  };
  if (flags["prepare-only"]) return { ...info, status: "PREPARED" };
  const work = join(dir, "work");
  const jobs = await batch([join(source, "manifest.json"), work]);
  const failed = jobs.units.find((row) => row.status !== "PASS");
  ensure(
    jobs.status === "PASS",
    "demo batch stopped. Inspect work/batch.json" +
      (failed?.error ? ": " + failed.error : ""),
  );
  const result = await scenario.run(dir, work);
  return { ...info, status: "PASS", units: jobs.passed, ...result };
}
