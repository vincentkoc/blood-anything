import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { convertApp } from "../../cli/app/convert.mjs";
import { project } from "./fixture.mjs";

function run(command, cwd, value) {
  mkdirSync(cwd);
  const env = { ...process.env };
  if (value === undefined) delete env.BA_CONVERT_VALUE;
  else env.BA_CONVERT_VALUE = value;
  const [program, ...args] = command;
  const { error, status, stdout, stderr } = spawnSync(program, args, {
    cwd,
    env,
  });
  assert.ifError(error);
  assert.equal(status, 0, stderr.toString());
  return { stdout, stderr, file: readFileSync(join(cwd, "output.txt")) };
}

async function compare(t, name, source) {
  const { base, src, dir } = project(t, source, name);
  const original = [name.endsWith(".py") ? "python3" : process.execPath, src];
  const result = await convertApp(src, dir);
  assert.equal(result.status, "BUILT");
  for (const [i, value] of [undefined, "café 🦊", ""].entries()) {
    const expected = run(original, join(base, "original-" + i), value);
    const actual = run([result.binary], join(base, "compiled-" + i), value);
    assert.deepEqual(actual, expected, "env value " + JSON.stringify(value));
  }
  return readFileSync(join(dir, "app/main.blood"), "utf8");
}

test("app convert preserves JS env defaults, UTF-8 files and exact stderr bytes", async (t) => {
  const main = await compare(
    t,
    "entry.mjs",
    `import fs from "node:fs";
const name = process.env.BA_CONVERT_VALUE ?? "missing";
const label = process.env.BA_CONVERT_VALUE || "empty or missing";
const path = "output" + ".txt";
fs.writeFileSync(path, name + ":" + label + "\\n");
const text = fs.readFileSync(path, "utf8");
process.stdout.write(text);
process.stderr.write("read: " + text);
process.stderr.write(name);
`,
  );
  assert.match(main, /needs \{ [^}]*std\.sys\.Env/);
  assert.match(main, /needs \{ [^}]*std\.sys\.Fs/);
  assert.match(main, /fails \{ [^}]*std\.Malformed/);
  assert.doesNotMatch(main, /Libc|std\.os\.eprint/);
});

test("app convert handles TypeScript bracket env keys and named fs imports", async (t) => {
  await compare(
    t,
    "entry.mts",
    `import { readFileSync, writeFileSync } from "fs";
const path: string = "output.txt";
writeFileSync(path, process.env["BA_CONVERT_VALUE"] ?? "fallback");
process.stderr.write(readFileSync(path, "utf8"));
`,
  );
});

test("app convert preserves Python getenv and environ defaults, pathlib and stderr", async (t) => {
  await compare(
    t,
    "entry.py",
    `import os
import sys
from pathlib import Path
name = os.getenv("BA_CONVERT_VALUE", "guest")
label = os.environ.get("BA_CONVERT_VALUE", "missing")
path = "output.txt"
Path(path).write_text(name + ":" + label)
text = Path(path).read_text()
sys.stdout.write(text)
sys.stderr.write("read: " + text)
`,
  );
});

test("app convert omits Env and Malformed for a file write with literal text", async (t) => {
  const { src, dir } = project(
    t,
    `import { writeFileSync } from "node:fs";
writeFileSync("output.txt", "parse_i64(");
`,
    "entry.mjs",
  );
  await convertApp(src, dir);
  const main = readFileSync(join(dir, "app/main.blood"), "utf8");
  assert.match(main, /std\.sys\.Fs/);
  assert.doesNotMatch(main, /std\.sys\.Env|std\.Malformed/);
});

test("app convert rejects unsupported imports, encodings and non-string writes", async (t) => {
  for (const [name, source, reason] of [
    [
      "entry.mjs",
      'import fs from "node:fs/promises";',
      /cannot resolve local import/,
    ],
    [
      "entry.py",
      "from pathlib import PurePath",
      /expected from pathlib import Path/,
    ],
    ["entry.py", "import os, subprocess", /unsupported Python import/],
    [
      "entry.mjs",
      'import fs from "fs"; const x = fs.readFileSync("x", "hex");',
      /UTF-8 encoding/,
    ],
    ["entry.mjs", 'writeFileSync("x", "oops");', /unsupported entry call/],
    [
      "entry.py",
      'from pathlib import Path\nPath("x").write_text(1)',
      /expected a string/,
    ],
    ["entry.mjs", "process.stderr.write(42);", /expected a string/],
  ]) {
    const { src, dir } = project(t, source, name);
    await assert.rejects(convertApp(src, dir), reason);
  }
});

test("app convert still rejects symlinked local dependencies alongside fs", async (t) => {
  const { base, src, dir } = project(
    t,
    `import fs from "fs";
import { label } from "./link.mjs";
fs.writeFileSync("x", label("a"));
`,
    "entry.mjs",
  );
  writeFileSync(
    join(base, "local.mjs"),
    "export function label(x) { return x; }",
  );
  symlinkSync("local.mjs", join(base, "link.mjs"));
  await assert.rejects(convertApp(src, dir), /local dependency uses a symlink/);
});
