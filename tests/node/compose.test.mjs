import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, existsSync, rmSync } from "node:fs";
import { project } from "./fixture.mjs";
import { root, run, readJson } from "../../cli/system.mjs";
import { compose } from "../../cli/compose.mjs";
import { batch } from "../../cli/batch.mjs";

test("compose delivers a complete multi-package consumer and host binary, refusing stale gates", async (t) => {
  const { base, dir } = project(t);
  const src = join(root, "examples/shop"),
    dest = join(base, "checkout");
  const result = await batch([join(src, "manifest.json"), dir]);
  assert.equal(result.status, "PASS", JSON.stringify(result));
  const command = (directory) =>
    compose([dir, join(src, "checkout.blood"), directory], {
      name: "checkout",
    });
  const report = command(dest);
  assert.equal(report.status, "BUILT");
  assert.deepEqual(
    report.libraries.map((lib) => lib.consumer_matches),
    [45, 43],
  );
  assert.ok(!JSON.stringify(report).includes(src));
  const another = join(base, "other");
  writeFileSync(join(dir, "benefits", "port.blood"), "// drift");
  assert.throws(() => command(another), /changed/);
  assert.equal(existsSync(another), false);
  rmSync(dir, { recursive: true });
  const cli = join(dest, "bin", "checkout");
  const spec = readJson(join(src, "commands.json"));
  for (const c of spec.cases) {
    const expected = run(process.execPath, ["entry.mjs", ...c.args], {
      cwd: src,
    });
    assert.deepEqual(run(cli, c.args, { cwd: base, quiet: true }), expected);
  }
});
