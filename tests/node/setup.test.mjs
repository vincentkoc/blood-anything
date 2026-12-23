import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { scratch, root } from "../../cli/system.mjs";
import { setup } from "../../cli/setup.mjs";

test("preview lists all skill resources, install is project-local, edits are preserved", () =>
  scratch((dir) => {
    const preview = setup([dir], { "dry-run": true });
    assert.equal(existsSync(join(dir, ".agents")), false);
    const done = setup([dir]);
    assert.equal(
      done.directory,
      join(realpathSync(dir), ".agents", "skills", "blood-anything"),
    );
    assert.deepEqual(preview.files, done.files);
    assert.ok(done.files.some((row) => row.file === "references/semantics.md"));
    for (const { file } of done.files)
      assert.deepEqual(
        readFileSync(join(done.directory, file)),
        readFileSync(join(root, "skills/blood-anything", file)),
      );
    const entry = join(done.directory, "SKILL.md");
    writeFileSync(entry, "custom");
    assert.throws(() => setup([dir]), /already exists/);
    assert.equal(readFileSync(entry, "utf8"), "custom");
    symlinkSync(done.directory, join(dir, ".claude"));
    assert.throws(() => setup([dir], { agent: "claude" }), /follow a link/);
    assert.throws(() => setup([dir], { agent: "unknown" }), /choose/);
  }));
