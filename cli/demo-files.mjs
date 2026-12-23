import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root, ensure, newDirectory, write } from "./system.mjs";

const extensions = {
  javascript: "mjs",
  typescript: "mts",
  python: "py",
  ruby: "rb",
  go: "go",
  rust: "rs",
};
export const languages = Object.freeze(Object.keys(extensions));
export function pricing(language) {
  ensure(
    languages.includes(language),
    "choose a language: " + languages.join(", "),
  );
  return {
    language,
    source: "pricing." + extensions[language],
    name: language === "go" ? "Shipping" : "shipping",
  };
}

function instructions({ language, source, name }) {
  const start = "blood-anything convert " + source + " " + name;
  return [
    "# Verify the free shipping boundary",
    "",
    "Keep this directory private. Run these commands here with a trusted copy of Blood Anything. Each conversion needs a new workspace.",
    "",
    "The three examples omit the exact threshold. The first port below uses `>` where the source uses `>=`. Expect exit 1 and inspect `broken/gate.json`. A compiler error counts as a failed demonstration.",
    "",
    "```sh",
    "blood-anything doctor --build --language " + language,
    start + " broken --cases cases.json --port wrong.blood --seed 42",
    "```",
    "",
    "The next port comes from the original source. Expect 103 matches, one native test and two sampled predicates. The library command also checks an independent Blood caller.",
    "",
    "```sh",
    start +
      " work --cases cases.json --tests port_tests.blood --props properties.json --seed 42",
    "blood-anything call work cases.json",
    "blood-anything canary work",
    "blood-anything library work fees --name fees",
    "blood-anything export work client",
    "node check.mjs",
    "```",
    "",
    "If the demo already created `work`, only repeat `call`, `canary` and `node check.mjs`. To repeat the conversions or exports, prepare another directory with `blood-anything demo NEW_DIR --prepare-only --language " +
      language +
      "`.",
    "",
  ].join("\n");
}

// Check the exported package through its public interface, without the CLI.
const check = [
  'import assert from "node:assert/strict";',
  'import { batch, port } from "./client/index.mjs";',
  "assert.deepEqual(batch([[4999, false], [5000, false], [5001, false], [0, true]]), [795, 0, 0, 0]);",
  "assert.equal(port(5000, false), 0);",
  'console.log("Shipping boundary verified.");',
  "",
].join("\n");

export function prepareDemo(dir, language = "javascript") {
  const spec = pricing(language);
  const files = [
    spec.source,
    "cases.json",
    "properties.json",
    "port_tests.blood",
    "wrong.blood",
  ].map((name) => [name, readFileSync(join(root, "examples", name))]);
  files.push(
    ["README.md", instructions(spec)],
    ["check.mjs", check],
    [".gitignore", "/broken/\n/work/\n/fees/\n/client/\n"],
  );
  newDirectory(dir);
  for (const [name, content] of files) write(join(dir, name), content);
  return {
    status: "PREPARED",
    mode: "demo",
    directory: dir,
    ...spec,
    files: files.map(([name]) => name),
  };
}
