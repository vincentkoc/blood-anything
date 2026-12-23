import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { demo, renderDemo } from "../../cli/demo.mjs";
import { guide, topics } from "../../cli/agent/guide.mjs";

test("opt-in demo skill matches every packaged guide and stays inside the new project", async (t) => {
  const { base } = project(t);
  for (const example of ["shop", "inventory", "shipping"]) {
    const dir = join(base, example);
    const prepared = await demo([dir], {
      example,
      "prepare-only": true,
      "with-skill": true,
    });
    assert.equal(prepared.status, "PREPARED");
    assert.equal(prepared.skill, ".agents/skills/blood-anything");
    for (const topic of topics) {
      const path =
        topic === "workflow" ? "SKILL.md" : "references/" + topic + ".md";
      assert.equal(
        readFileSync(join(dir, prepared.skill, path), "utf8"),
        guide([topic]).markdown,
      );
    }
    assert.match(renderDemo(prepared), /\.agents\/skills/);
    assert(!existsSync(join(base, ".agents")));
    await assert.rejects(
      demo([dir], { example, "with-skill": true }),
      /already exists/,
    );
  }
});
