import { test } from "node:test";
import assert from "node:assert/strict";
import { scratch } from "../../cli/system.mjs";
import {
  checkCode,
  compilePort,
  decode,
  harness,
  replay,
} from "../../cli/native.mjs";

test("invalid framing, truncated data and wrong numeric types cannot pass", () => {
  for (const line of [
    "",
    "1",
    "1.0\n",
    "1\n2\n",
    "-0\n",
    "true\n",
    "1e0\n",
    "null\n",
  ]) {
    assert.throws(() => decode(Buffer.from(line), 1, "i64"));
  }
  assert.throws(() => decode(Buffer.from([0xff, 10]), 1, "str"));
  assert.deepEqual(decode(Buffer.from('"猫"\n'), 1, "str"), ["猫"]);
  assert.throws(() => checkCode("// comment\nTODO_PORT"), /implement/);
  assert.throws(() => checkCode("std.sys.Stdio"), /effects/);
  assert.throws(
    () => checkCode("pub fn port(x: i64) -> i64 { dbg(x) }"),
    /dbg/,
  );
  assert.doesNotThrow(() => checkCode('"std.sys.Stdio TODO_PORT dbg(x)"'));
  assert.doesNotThrow(() =>
    checkCode("pub fn port(x: i64) -> i64 { x.dbg() }"),
  );
  assert.ok(
    harness('"@ARGS@"', { types: ["bool"], result: "bool" }).includes(
      '"@ARGS@"',
    ),
  );
});

test("a real native test and stdin runner preserve line breaks and Unicode", () => {
  const target = {
    types: ["str"],
    result: "str",
    code: "pub fn port(s: str) -> str { s.clone() }",
    tests: 'namespace replay\ntest "pass" { assert port("a") == "a" }',
  };
  scratch((dir) => {
    const built = compilePort(dir, target, true);
    assert.equal(built.testCount, 1);
    const rows = [["a\nb"], ["猫🙂"], ['"'], ["\u2028"], [""]];
    assert.deepEqual(replay(built.path, rows, target.result), rows.flat());
  });
  assert.throws(
    () =>
      scratch((dir) =>
        compilePort(
          dir,
          { ...target, tests: target.tests.replace('== "a"', '== "b"') },
          true,
        ),
      ),
    /blood exited/,
  );
});

test("a test file without an executable test cannot count as evidence", () => {
  const target = {
    code: "pub fn port(x: i64) -> i64 { x }",
    tests: "namespace replay\n// no assertions\n",
    types: ["i64"],
    result: "i64",
  };
  assert.throws(
    () => scratch((dir) => compilePort(dir, target, true)),
    /every native test|blood exited/,
  );
});
