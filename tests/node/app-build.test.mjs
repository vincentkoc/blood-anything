import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root, scratch, save, run } from "../../cli/system.mjs";
import { buildApp, packageInputs } from "../../cli/app/build.mjs";

test("package builds copy regular Blood sources and execute an independent command", () => {
  scratch((dir) => {
    const source = join(dir, "source");
    cpSync(join(root, "examples/app/blood"), source, { recursive: true });
    mkdirSync(join(source, ".blood"));
    const build = join(dir, "build");
    mkdirSync(build);
    const built = buildApp(build, source);
    assert.deepEqual(Object.keys(built.sources), [
      "main.blood",
      "package.blood",
    ]);
    assert.equal(run(built.path, ["Ada"]).toString(), "hello, Ada!\n");
  });
});
test("composition never follows unlisted paths or source symlinks", () =>
  scratch((dir) => {
    symlinkSync(
      join(root, "examples/app/blood/main.blood"),
      join(dir, "linked.blood"),
    );
    assert.throws(() => packageInputs(dir), /regular/);
    writeFileSync(join(dir, "workspace.blood"), "workspace");
    save(join(dir, "contract.json"), {
      schema: 1,
      entry: "checkout.main",
      files: { "../secret.blood": "hash", "workspace.blood": "hash" },
    });
    assert.throws(() => packageInputs(dir), /source path/);
  }));
