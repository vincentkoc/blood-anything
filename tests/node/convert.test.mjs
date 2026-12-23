import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { convert } from "../../cli/convert.mjs";
import { gate, approved } from "../../cli/gate.mjs";
import { root } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

const example = (name) => join(root, "examples", name);
for (const ext of ["mjs", "mts", "py", "go", "rb", "rs"]) {
  test(
    "convert, compile and gate the shipped " + ext + " source",
    async (t) => {
      const { dir } = project(t);
      const flags = { seed: 23, count: 20, props: example("properties.json") };
      if (ext === "py") {
        flags["from-tests"] = example("exercise.py");
        flags.tests = example("port_tests.blood");
      } else flags.cases = example("cases.json");
      const result = await convert(
        [
          example("pricing." + ext),
          ext === "go" ? "Shipping" : "shipping",
          dir,
        ],
        flags,
      );
      assert.equal(result.status, "PASS");
      assert.equal(result.matched, 43);
      assert.equal(result.translation, "automatic");
      assert.equal(result.native_tests, ext === "py");
      assert.equal(approved(dir).report.properties.length, 2);
    },
  );
}
test("invalid budgets and rejected rules cannot be silently bypassed", async (t) => {
  const { dir, src, base } = project(t);
  await assert.rejects(convert([src, "fee", dir], { count: "0" }), /--count/);
  assert.equal(existsSync(dir), false);
  const props = join(base, "rules.json");
  writeFileSync(props, '{"always":"result == True"}');
  const report = await convert([src, "fee", dir], { props });
  assert.equal(report.status, "FAIL");
  assert.equal(report.first_violation.property, "always");
  await assert.rejects(gate(dir), /requested properties/);
});
test("manual code and a failed comparison remain available for repair", async (t) => {
  const { dir } = project(t);
  const result = await convert([example("pricing.mjs"), "shipping", dir], {
    port: example("wrong.blood"),
    cases: example("cases.json"),
    props: example("properties.json"),
    seed: 8,
  });
  assert.equal(result.translation, "supplied");
  assert.equal(result.status, "FAIL");
  assert.equal(result.first_violation.side, "port");
  assert.deepEqual(result.first_mismatch.args, [5000, false]);
  assert.equal(existsSync(join(dir, "record.json")), true);
  assert.throws(() => approved(dir), /not passed/);
});
