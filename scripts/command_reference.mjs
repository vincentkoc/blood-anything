import { readFileSync, writeFileSync } from "node:fs";
import { describe } from "../cli/main.mjs";

const groups = [
  [
    "Get started",
    "demo doctor toolchain setup guide exercise selftest verifier",
  ],
  [
    "Choose a boundary",
    "projects analyze plan project obligations next summary inspect worth-it capture",
  ],
  ["Translate and record", "convert go bridge record props batch brief status"],
  [
    "Check behavior",
    "build diff gate coverage confidence challenge fuzz shrink canary mutate drift report contract",
  ],
  [
    "Deliver and maintain",
    "call library export compose app route shadow enable disable bench",
  ],
  ["Connect an agent", "mcp"],
];
const reference = new URL("../docs/commands.md", import.meta.url);
const catalog = describe();
const commands = new Map(catalog.commands.map((row) => [row.name, row]));
const code = (value) => "`" + value.replaceAll("|", "\\|") + "`";
const lines = [
  "# Command reference",
  "",
  "Use `blood-anything help COMMAND` for option descriptions. Run `blood-anything help --json` to inspect the whole catalog or `blood-anything help COMMAND --json` for one entry. Both work offline without a compiler.",
  "",
  "For a script, append `--json` to the command. The `mcp` server reserves standard output for its protocol. A mismatch exits with 1. Invalid input, an unavailable tool or exhausted probes exit with 2.",
  "",
  "In the tables, start each invocation with `blood-anything`. Brackets mark optional arguments. Options taking a value appear with `VALUE`. A signed integer range takes two numbers, such as `--int-range -10 20`.",
  "",
  "See [installation](install.md), [translation](conversion.md), [project migration](projects.md), [verification](verifier.md), [rollout](rollout.md) and [application contracts](apps.md).",
  "",
];
for (const [heading, names] of groups) {
  lines.push(
    "## " + heading,
    "",
    "| Invocation | Purpose | Options |",
    "| --- | --- | --- |",
  );
  for (const name of names.split(" ")) {
    const row = commands.get(name);
    if (!row) throw new Error("Unknown or repeated command: " + name);
    commands.delete(name);
    const flags = Object.entries(row.options).map(([key, spec]) =>
      code(
        "--" +
          key +
          (key === "int-range"
            ? " LOW HIGH"
            : spec.type === "string"
              ? " VALUE"
              : ""),
      ),
    );
    lines.push(
      "| " +
        code((name + " " + row.usage).trim()) +
        " | " +
        row.description.replaceAll("|", "\\|") +
        " | " +
        (flags.join(", ") || "—") +
        " |",
    );
  }
  lines.push("");
}
if (commands.size)
  throw new Error(
    "Place these commands in a group: " + [...commands.keys()].join(", "),
  );
const expected = lines.join("\n");
if (process.argv.length === 3 && process.argv[2] === "--write")
  writeFileSync(reference, expected);
else if (
  process.argv.length !== 2 ||
  readFileSync(reference, "utf8") !== expected
)
  throw new Error(
    "Refresh the command reference with node scripts/command_reference.mjs --write",
  );
console.log("Verified " + catalog.commands.length + " command entries.");
