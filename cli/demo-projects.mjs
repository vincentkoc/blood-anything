import { join } from "node:path";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { app } from "./app/main.mjs";
import { compose } from "./compose.mjs";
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

async function shop(dir, work) {
  const path = (...parts) => join(dir, ...parts);
  const checkout = path("checkout"),
    receipt = path("app-check"),
    release = path("release");
  const project = compose([work, path("source", "checkout.blood"), checkout], {
    name: "checkout",
  });
  const counts = project.libraries.map((row) => row.consumer_matches);
  ensure(
    isDeepStrictEqual(counts, [45, 43]),
    "expected both independent callers to match 88 calls",
  );
  await app(["record", path("source", "commands.json"), receipt]);
  const gate = await app(["gate", receipt], { package: checkout });
  ensure(
    gate.status === "PASS" && gate.total === 8 && gate.matched === 8,
    "checkout did not match the original command",
  );
  const output = await app(["export", receipt, release]);
  ensure(
    output.binary_sha256 === gate.binary_sha256,
    "export differs from the tested checkout",
  );
  const replay = await app(["replay", receipt], {
    binary: join(release, "app"),
  });
  ensure(
    replay.status === "PASS" && replay.matched === gate.matched,
    "exported app failed offline replay",
  );
  return {
    consumer_matches: counts[0] + counts[1],
    app_matches: replay.matched,
    exports: ["release"],
    result:
      "Checked two libraries on 88 calls. The exported checkout matched all 8 command cases.",
  };
}

const examples = {
  shop: {
    path: "shop",
    language: "typescript + javascript",
    files: [
      "accounts.json",
      "benefits.mts",
      "checkout.blood",
      "commands.json",
      "coupons.json",
      "entry.mjs",
      "fees.mjs",
      "manifest.json",
    ],
    outputs: ["work", "checkout", "app-check", "release"],
    instructions: [
      "# Convert a checkout command",
      "",
      "The TypeScript account check counts UTF-16 units. Four emoji qualify even though there are only four Unicode code points. JavaScript computes the fee. Review source/checkout.blood, which connects both translated libraries.",
      "",
      "```sh",
      "blood-anything project source",
      "blood-anything batch source/manifest.json work",
      "blood-anything compose work source/checkout.blood checkout --name checkout",
      "blood-anything app record source/commands.json app-check",
      "blood-anything app gate app-check --package checkout",
      "blood-anything app export app-check release",
      "blood-anything app replay app-check --binary release/app",
      "./release/app guest expired",
      "./release/app '🙂🙂🙂🙂'",
      "```",
      "",
      "The last two invocations print 795 and 0. The exported binary runs on this platform without the sources or the converter.",
    ],
    run: shop,
  },
  inventory: {
    path: "rust/inventory",
    outputs: ["work", "stock"],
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
  write(
    join(dir, ".gitignore"),
    scenario.outputs.map((name) => "/" + name + "/\n").join(""),
  );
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
