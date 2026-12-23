import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { bind } from "@vincentkoc/blood-anything";
import { fixture } from "./fixture.mjs";
import { gate } from "../../cli/gate.mjs";
import { load } from "../../cli/workspace.mjs";
import { switchRoute } from "../../cli/route.mjs";

for (const keep of [false, true]) {
  test(
    "shadow retention is " + (keep ? "requested" : "off by default"),
    async (t) => {
      const { src, dir } = await fixture(t);
      const port = join(dir, "port.blood");
      const wrong = "pub fn port(x:i64)->bool{x>=0 && x!=34121}";
      writeFileSync(port, wrong);
      const receipt = await gate(dir, { seed: 2, count: 3 });
      const warnings = [];
      const fee = await bind(src, "fee", dir, {
        onWarning: (code) => warnings.push(code),
      });
      assert.equal(switchRoute(dir, "shadow", { keep }).keep ?? false, keep);
      assert.equal(fee(34121), true);
      assert.deepEqual(warnings, ["BLOOD_SHADOW_MISMATCH"]);
      assert.deepEqual(
        load(dir).baseline.regressions,
        keep ? [{ args: [34121], expected: true }] : [],
      );
      assert.ok(
        !readFileSync(
          join(dir, ".blood", "shadow-" + receipt.port_sha256 + ".json"),
          "utf8",
        ).includes("34121"),
      );
      if (keep) {
        writeFileSync(port, wrong + "\n// insufficient repair");
        const retry = await gate(dir, { seed: 1337, count: 4 });
        assert.equal(retry.first_mismatch.group, "regression");
        assert.deepEqual(retry.first_mismatch.args, [34121]);
      }
    },
  );
}
