import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { root, readJson } from "../../cli/system.mjs";
import { convert } from "../../cli/convert.mjs";
import { call } from "../../cli/deliver.mjs";
import { library } from "../../cli/library.mjs";

test("Rust postage quote becomes a verified Blood library with the same boundary behavior", async (t) => {
  const { base, dir } = project(t);
  const path = (file) => join(root, "examples/rust", file);
  const result = await convert([path("quote.rs"), "quote", dir], {
    cases: path("cases.json"),
    tests: path("tests.blood"),
    props: path("properties.json"),
    seed: 31,
    count: 50,
  });
  assert.equal(result.status, "PASS");
  assert.equal(result.matched, 106);
  assert.equal(result.native_test_count, 2);
  assert.equal(result.properties.length, 3);
  assert.deepEqual(
    call(dir, readJson(path("cases.json"))),
    [350, 350, 600, 800, 0, 850],
  );
  const pkg = library(dir, join(base, "postage"), "postage");
  assert.equal(pkg.entry, "postage.port");
  assert.equal(pkg.consumer_matches, 106);
});
