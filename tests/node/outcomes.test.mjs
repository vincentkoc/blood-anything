import { test } from "node:test";
import assert from "node:assert/strict";
import { results, inputs, inputDigest } from "../../cli/contract.mjs";
import { decode } from "../../cli/native.mjs";
import { outcome } from "../../cli/outcomes.mjs";

test("only declared option and result outputs can carry absence or a tagged scalar", () => {
  const type = "Result<i64, str>";
  assert.equal(results([{ ok: 0 }, { err: "" }, { err: "🙂" }], 3, type), type);
  assert.equal(results([null, false, true], 3, "Option<bool>"), "Option<bool>");
  assert.equal(results(["", null, "\0"], 3, "Option<str>"), "Option<str>");
  assert.notEqual(inputDigest([{ ok: 0 }]), inputDigest([{ err: 0 }]));
  for (const value of [
    null,
    {},
    [],
    { ok: false },
    { err: 1 },
    { err: null },
    { ok: 1, err: "" },
    { ok: 1, a: 1 },
    { data: 5 },
    { ok: -0 },
    { err: "\ud820" },
    { ok: 2147483648 },
  ]) {
    assert.throws(() => results([value], 1, type));
  }
  for (const x of [null, { ok: 42 }, { err: "" }]) {
    assert.throws(() => inputs([[x]]));
    assert.throws(() => results([x], 1));
  }
  for (const kind of [
    "Option<float>",
    "Result<bool,bool>",
    "Result<i64, Option<i64>>",
    "str",
    "Option<Option<str>>",
  ])
    assert.equal(outcome(kind), null);
});

test("a typed native outcome has one unambiguous tag and an exact payload", () => {
  const read = (text, type = "Result<i64, str>") =>
    decode(Buffer.from(text + "\n"), 1, type)[0];
  assert.deepEqual(read('{"ok":-2147483648}'), { ok: -2147483648 });
  assert.deepEqual(read('{"err":"bad\\n🙂\\\""}'), { err: 'bad\n🙂"' });
  assert.equal(read("null", "Option<i64>"), null);
  assert.equal(read("0", "Option<i64>"), 0);
  for (const bad of [
    '{"ok":0,"ok":0}',
    '{"err":"","err":"ok"}',
    '{"err":"x","ok":0}',
    '{"err":null}',
    '{"ok":1e0}',
    '{"ok":-0}',
    '{"ok":1.0000000000000001}',
    "{}",
    "true",
    '{"Ok":1}',
    '{"ok":{"ok":1}}',
    "null",
  ])
    assert.throws(() => read(bad), bad);
  for (const bad of ["0.0", "-0", "1e0", "false"])
    assert.throws(() => read(bad, "Option<i64>"));
});
