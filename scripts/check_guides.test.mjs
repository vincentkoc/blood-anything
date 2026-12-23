import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateGuide } from "./check_guides.mjs";

test("guide checks inspect local targets, headings and documented CLI flags without executing examples", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "guide-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "README.md");
  writeFileSync(join(root, "usage.md"), "# A valid heading");
  const commands = new Map([
    ["demo", { options: { "prepare-only": {} }, json: true }],
  ]);
  const validate = (text) => {
    writeFileSync(file, text);
    return validateGuide(root, file, commands);
  };
  const example = (cmd) => "```sh\n" + cmd + "\n```\n";
  const good = example("blood-anything demo dir \\\n  --prepare-only --json");
  assert.deepEqual(validate(good + "[Use](usage.md#a-valid-heading)"), {
    links: 1,
    calls: 1,
  });
  assert.throws(() => validate("[Use](missing.md)"), /missing local/);
  assert.throws(() => validate("[Use](usage.md#other)"), /missing heading/);
  assert.throws(
    () => validate(example("blood-anything retired")),
    /unknown CLI/,
  );
  assert.throws(
    () =>
      validate(example("npx --no-install blood-anything demo new --retired")),
    /unknown demo option/,
  );
  assert.equal(
    validate(example("npx skills add demo --skill blood-anything --copy"))
      .calls,
    0,
  );
});
