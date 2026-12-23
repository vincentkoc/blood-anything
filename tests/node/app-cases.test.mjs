import { test } from "node:test";
import assert from "node:assert/strict";
import { validate, observeCli, differences } from "../../cli/app/cases.mjs";

test("CLI contracts reject ignored fields and empty, malformed or ambiguous inputs", () => {
  const good = { kind: "cli", command: ["echo"], cases: [{}] };
  for (const bad of [
    { command: [] },
    { command: "echo" },
    { cases: [] },
    { cases: [null] },
    { cases: [{ stdin: 2 }] },
    { cases: [{ argv: ["a"] }] },
    { cases: [{ args: ["\0"] }] },
    { args: ["x"] },
  ]) {
    assert.throws(() => validate({ ...good, ...bad }));
  }
});
test("exact binary output, stdin, stderr, literal arguments and nonzero exits are observable", () => {
  const cmd = [
    process.execPath,
    "-e",
    "process.stdin.pipe(process.stdout);process.stderr.write(Buffer.from([0,255]));process.exitCode=process.argv[1].length",
  ];
  const spec = {
    kind: "cli",
    command: cmd,
    cases: [{ stdin: "猫", args: ["$foo"] }, { args: ["a"] }],
  };
  const result = observeCli(spec, process.cwd());
  assert.deepEqual(result[0], {
    exit: 4,
    stdout: Buffer.from("猫").toString("base64"),
    stderr: "AP8=",
  });
  const changed = structuredClone(result);
  changed[1].stderr = "AA==";
  const report = differences(result, changed);
  assert.deepEqual(report.first_mismatch, {
    case: 2,
    field: "stderr",
    offset: 1,
    expected_bytes: 2,
    actual_bytes: 1,
  });
  assert.equal(report.matched, 1);
  assert.throws(() => differences(result, []), /result count/);
});
