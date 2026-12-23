import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { readdirSync, rmSync } from "node:fs";
import { project } from "./fixture.mjs";
import { convert } from "../../cli/convert.mjs";
import { bundle, call } from "../../cli/deliver.mjs";
import { library } from "../../cli/library.mjs";
import { canary } from "../../cli/canary.mjs";
import { confidence } from "../../cli/confidence.mjs";
import { save } from "../../cli/system.mjs";

for (const [type, first, last, answers, variants] of [
  ["Option<i32>", "None", "Some(x)", [null, 0, 1], { none: 1, some: 2 }],
  [
    "Result<i32, &'static str>",
    'Err("value 🚲")',
    "Ok(x)",
    [{ err: "value 🚲" }, { ok: 0 }, { ok: 1 }],
    { err: 1, ok: 2 },
  ],
]) {
  test(
    "an independent library and offline binding reproduce " + type,
    async (t) => {
      const { base, dir, src } = project(
        t,
        "pub fn f(x:i32)->" +
          type +
          "{if x<0{" +
          first +
          "}else{" +
          last +
          "}}",
        "outcome.rs",
      );
      const cases = join(base, "cases.json"),
        rows = [[-1], [0], [1]],
        out = join(base, "out");
      save(cases, rows);
      const receipt = await convert([src, "f", dir], {
        cases,
        seed: 82,
        count: 6,
      });
      assert.equal(receipt.status, "PASS");
      assert.deepEqual(call(dir, rows), answers);
      assert.deepEqual(confidence(dir).coverage.variants, variants);
      assert.equal(canary([dir]).rejected, receipt.total);
      const lib = library(dir, join(base, "lib"), "returns");
      assert.equal(lib.schema, 2);
      assert.equal(lib.consumer_matches, receipt.total);
      assert.equal(bundle(dir, out).schema, 2);
      assert.deepEqual(readdirSync(out).sort(), [
        "contract.json",
        "index.mjs",
        "outcomes.mjs",
        "runner",
      ]);
      rmSync(src);
      rmSync(dir, { recursive: true });
      const api = await import(pathToFileURL(join(out, "index.mjs")));
      assert.deepEqual(api.batch(rows), answers);
      assert.deepEqual(api.port(-1), answers[0]);
      assert.throws(() => api.port(null), /outside/);
    },
  );
}
