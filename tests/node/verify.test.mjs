import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilerVersion } from "../../cli/native.mjs";
import { approved, gate } from "../../cli/gate.mjs";
import { fixture } from "./fixture.mjs";

test("the gate runs a native verify property and rejects a one-cent error", async (t) => {
  const { dir } = await fixture(
    t,
    "export const fee=(start:number,delta:number,balance:number):boolean=>start+delta===balance;\n",
  );
  const tests = `// blood-anything: verify
namespace replay

test "one cent changes the balance" {
    verify.property(seed: 17, trials: 50) { mut t =>
        let start = t.pick(10000).to_i64()
        let delta = t.pick(2001).to_i64() - 1000
        let expected = start + delta
        port(start, delta, expected) && !port(start, delta, expected + 1)
    }
}
`;
  writeFileSync(join(dir, "port_tests.blood"), tests.replaceAll("\n", "\r\n"));
  const compiler = compilerVersion();
  const required = process.env.BLOOD_ANYTHING_REQUIRE_VERIFY === "1";
  if (required) assert.match(compiler, /^blood 0\.0\.(28|30)(?:\s|$)/);
  if (!/^blood 0\.0\.(26|28|30)(?:\s|$)/.test(compiler)) {
    await assert.rejects(
      gate(dir),
      /pkg\/verify requires Blood 0\.0\.26, 0\.0\.28 or 0\.0\.30/,
    );
    return;
  }
  let report;
  try {
    report = await gate(dir);
  } catch (error) {
    if (!error.message.includes("official dependency verify is not cached"))
      throw error;
    assert.throws(() => approved(dir));
    if (required) throw error;
    return t.skip(
      "Run blood pkg fetch with the matching verify lock as described in docs/gate.md",
    );
  }
  assert.equal(report.status, "PASS");
  assert.equal(report.native_test_count, 1);
  assert.equal(approved(dir).report.gate_id, report.gate_id);
  writeFileSync(
    join(dir, "port.blood"),
    `pub fn port(start: i64, delta: i64, balance: i64) -> bool {
    let expected = start + delta
    balance == expected || balance == expected + 1
}
`,
  );
  await assert.rejects(gate(dir), /property failed/);
  assert.throws(() => approved(dir));
});
