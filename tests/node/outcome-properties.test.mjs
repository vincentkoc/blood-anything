import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../../cli/properties.mjs";

test("properties check success, error tag, payload and optional presence without unchecked unwraps", async () => {
  const type = "Result<i64, str>";
  const rows = [[-2], [0], [1]];
  const rules = {
    sign: "is_ok(result) == (a0 >= 0)",
    error: 'err_is(result, "negative") == (a0 < 0)',
    identity: "is_err(result) or ok_is(result, a0)",
  };
  const values = [{ err: "negative" }, { ok: 0 }, { ok: 1 }];
  assert.equal(await evaluate(rules, rows, values, "original", type), null);
  const bad = await evaluate(
    rules,
    rows,
    [{ err: "wrong" }, ...values.slice(1)],
    "port",
    type,
  );
  assert.deepEqual(bad, {
    side: "port",
    property: "error",
    args: [-2],
    result: { err: "wrong" },
  });
  const options = {
    presence: "is_some(result) == (a0 >= 0)",
    exact: "is_none(result) or some_is(result, a0)",
  };
  assert.equal(
    await evaluate(options, rows, [null, 0, 1], "original", "Option<i64>"),
    null,
  );
  assert.equal(
    (await evaluate(options, rows, [null, 1, 1], "port", "Option<i64>"))
      .property,
    "exact",
  );
});
test("outcome properties reject the wrong shape even on the unobserved arm", async () => {
  for (const expr of [
    "is_some(result)",
    "ok_is(result, True)",
    "is_ok(a0) or is_err(result)",
    "is_err(result) or err_is(result, 3)",
    "result == result",
    "is_err(result, 2)",
    "result.err",
  ]) {
    await assert.rejects(
      evaluate(
        { invalid: expr },
        [[0]],
        [{ err: "x" }],
        "port",
        "Result<i64, str>",
      ),
      undefined,
      expr,
    );
  }
  await assert.rejects(
    evaluate({ wrong: "is_some(result)" }, [[0]], [true], "port", "bool"),
  );
});
