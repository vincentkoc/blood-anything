import { test } from "node:test";
import assert from "node:assert/strict";
import { trace } from "../../cli/workload/trace.mjs";

test("instrumentation preserves repeats, receiver and exact returned values", () => {
  const capture = trace();
  const fn = new Proxy(function (v) {
    return v + this.offset;
  }, capture);
  for (const n of [3, 2, 3]) assert.equal(fn.call({ offset: 2 }, n), n + 2);
  assert.deepEqual(capture.finish(), [
    [[3], [2], [3]],
    [5, 4, 5],
  ]);
});

test("observed exceptions, bad values, empty traces and truncated batches invalidate the whole recording", () => {
  for (const value of [
    -0,
    1.2,
    null,
    undefined,
    NaN,
    Infinity,
    2147483648,
    [],
    {},
    9007199254740993n,
    "\ud800",
    Promise.resolve(1),
  ]) {
    const capture = trace();
    const fn = new Proxy((x) => x, capture);
    fn(1);
    assert.ok(Object.is(fn(value), value));
    assert.throws(() => capture.finish(), /scalar/);
  }
  const capture = trace(1);
  assert.throws(() => capture.finish(), /complete calls/);
  const identity = new Proxy((x) => x, capture);
  identity(1);
  identity(2);
  assert.throws(() => capture.finish(), /limit/);
  const thrown = trace();
  const f = new Proxy(() => {
    throw new TypeError("from the workload");
  }, thrown);
  assert.throws(() => f(3), TypeError);
  assert.throws(() => thrown.finish(), /thrown call/);
});
