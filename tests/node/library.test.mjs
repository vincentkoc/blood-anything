import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gate, approved } from "../../cli/gate.mjs";
import { sourceFiles, library, checkConsumer } from "../../cli/library.mjs";
import { fixture } from "./fixture.mjs";

test("a separate Blood consumer replays the entire exact approved sequence", async (t) => {
  const { dir, base } = await fixture(t);
  const pass = await gate(dir, { count: 10, seed: -3 });
  const dest = join(base, "package");
  for (const name of ["std", "replay", "dash-name", "a/b", "9abc"])
    assert.throws(() => sourceFiles(name, {}), /package name/);
  const report = library(dir, dest, "fees");
  assert.equal(report.consumer_matches, pass.total);
  assert.equal(report.entry, "fees.port");
  assert.deepEqual(readdirSync(dest).sort(), [
    "contract.json",
    "lib.blood",
    "package.blood",
  ]);
  assert.match(
    readFileSync(join(dest, "lib.blood"), "utf8"),
    /^namespace fees\n/,
  );
  assert.throws(() => library(dir, dest, "fees"), /already exists/);
  const approval = approved(dir);
  const altered = sourceFiles("fees", {
    code: "pub fn port(x: i64) -> bool { x > 0 }\n",
  });
  assert.throws(
    () => checkConsumer("fees", altered, approval),
    /consumer differs/,
  );
});
