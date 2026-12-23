import { test } from "node:test";
import assert from "node:assert/strict";
import { renameSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { demo, renderDemo } from "../../cli/demo.mjs";
import { project } from "./fixture.mjs";
import { run } from "../../cli/system.mjs";

test("the checkout demo provides a portable source project without running any build in prepare mode", async (t) => {
  const { dir } = project(t);
  const info = await demo([dir], { example: "shop", "prepare-only": true });
  assert.equal(info.status, "PREPARED");
  assert.match(
    readFileSync(join(dir, "README.md"), "utf8"),
    /app gate app-check --package checkout/,
  );
  assert(!existsSync(join(dir, "release")));
  for (const file of info.files) assert(existsSync(join(dir, file)), file);
});

test("two demo libraries become an independent checkout executable", async (t) => {
  const { dir } = project(t);
  const result = await demo([dir], { example: "shop" });
  assert.equal(result.units, 2);
  assert.equal(result.status, "PASS");
  assert.equal(result.consumer_matches, 88);
  assert.equal(result.app_matches, 8);
  assert.match(renderDemo(result), /8 command cases/);
  for (const name of ["source", "work", "checkout", "app-check"])
    renameSync(join(dir, name), join(dir, "away-" + name));
  const invoke = (...args) =>
    run(join(dir, "release", "app"), args, { quiet: true })
      .toString()
      .trim();
  assert.equal(invoke("guest", "expired"), "795");
  assert.equal(invoke("🙂🙂🙂🙂"), "0");
});
