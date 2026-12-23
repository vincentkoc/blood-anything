import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { root } from "../../cli/system.mjs";
import { guide, topics } from "../../cli/agent/guide.mjs";
import { project } from "./fixture.mjs";

test("every bundled topic fits one bounded reply and resolves inside the installed skill", () => {
  const overview = guide([]);
  assert.match(overview.markdown, /name: blood-anything/);
  const linked = [
    ...overview.markdown.matchAll(/\]\(references\/([a-z]+)\.md\)/g),
  ].map((m) => m[1]);
  assert.deepEqual(new Set([...linked, "workflow"]), new Set(topics));
  for (const name of linked) {
    assert.equal(
      guide([name]).markdown,
      readFileSync(
        join(root, "skills/blood-anything/references", name + ".md"),
        "utf8",
      ),
    );
  }
  for (const key of ["constructor", "../../README", "SKILL.md", "", "toString"])
    assert.throws(() => guide([key]), /choose a guide/);
});
test("the CLI prints the guide as Markdown or structured data outside the project", (t) => {
  const { base } = project(t);
  for (const json of [false, true]) {
    const run = spawnSync(
      process.execPath,
      [
        join(root, "bin/blood-anything.mjs"),
        "guide",
        "verification",
        ...(json ? ["--json"] : []),
      ],
      { encoding: "utf8", cwd: base },
    );
    assert.equal(run.status, 0, run.stderr);
    comparing(json ? JSON.parse(run.stdout).markdown : run.stdout);
  }
  function comparing(value) {
    assert.equal(value.trim(), guide(["verification"]).markdown.trim());
  }
});
