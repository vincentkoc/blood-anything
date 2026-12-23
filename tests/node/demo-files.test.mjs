import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import {
  lstatSync,
  existsSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { prepareDemo, languages, pricing } from "../../cli/demo-files.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { project } from "./fixture.mjs";

test("the packaged demo prepares one valid entry point per supported language", async (t) => {
  const { base } = project(t);
  assert.equal(languages.length, 6);
  assert.equal(pricing("go").name, "Shipping");
  for (const language of languages) {
    const dir = join(base, "folder with spaces", language);
    const prepared = prepareDemo(dir, language);
    assert.equal(prepared.status, "PREPARED");
    assert.deepEqual(
      readdirSync(dir).sort(),
      [
        prepared.source,
        "cases.json",
        "properties.json",
        "port_tests.blood",
        "wrong.blood",
        "README.md",
        "check.mjs",
        ".gitignore",
      ].sort(),
    );
    assert.equal(lstatSync(dir).mode & 0o077, 0);
    const info = await inspectFile(
      join(dir, prepared.source),
      prepared.name,
      "i64,bool->i64",
    );
    assert.equal(info.decision, "automatic", info.reason);
    const readme = readFileSync(join(dir, "README.md"), "utf8");
    assert.ok(
      readme.includes(
        "convert " + prepared.source + " " + prepared.name + " work ",
      ),
    );
    assert(!readme.includes(base));
  }
});
test("an unknown language, occupied directory or symlink cannot replace local work", (t) => {
  const { base, dir, src } = project(t);
  for (const key of ["../other", "constructor", "__proto__", ""])
    assert.throws(() => prepareDemo(dir, key), /choose a language/);
  assert.equal(existsSync(dir), false);
  writeFileSync(src, "keep");
  for (const path of [base, src])
    assert.throws(() => prepareDemo(path), /already exists/);
  symlinkSync(base, dir);
  assert.throws(() => prepareDemo(dir), /already exists/);
  assert.equal(readFileSync(src, "utf8"), "keep");
  assert.equal(existsSync(join(base, "wrong.blood")), false);
});
