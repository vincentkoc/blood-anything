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

test("the lockfile is part of the package snapshot and the local store is not", () =>
  scratch((dir) => {
    writeFileSync(join(dir, "package.blood"), 'Package { name: "test" }');
    mkdirSync(join(dir, ".blood"));
    const lock = join(dir, "package.lock");
    writeFileSync(lock, "Lock { deps: [] }");
    const before = packageInputs(dir);
    assert.deepEqual(
      [...before.files.keys()],
      ["package.blood", "package.lock"],
    );
    assert.equal(
      before.files.get("package.lock").toString(),
      "Lock { deps: [] }",
    );
    writeFileSync(lock, "changed");
    assert.notEqual(
      packageInputs(dir).sources["package.lock"],
      before.sources["package.lock"],
    );
    symlinkSync(lock, join(dir, "linked.blood"));
    assert.throws(() => packageInputs(dir), /regular/);
  }));
