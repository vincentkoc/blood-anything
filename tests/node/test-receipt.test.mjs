import { test } from "node:test";
import assert from "node:assert/strict";
import { testCount } from "../../cli/toolchain/receipt.mjs";

test("counts alone cannot stand in for completed native test observations", () => {
  const observed = { engine: "native", stop: "Complete", ran: 1 };
  const row = {
    cached: false,
    engine: "native",
    refusal: "",
    observation: observed,
  };
  const report = {
    ok: true,
    requested_engine: "native",
    exit_code: 0,
    picked: 1,
    executed: 1,
    passed: 1,
    cached: 0,
    skipped: 0,
    refused: 0,
    omitted: 0,
    failed: 0,
    choices: [row],
  };
  assert.equal(testCount(report), 1);
  for (const fields of [
    { choices: undefined },
    { choices: [] },
    { choices: [row, row] },
    { requested_engine: "vm" },
    { cached: 1 },
    { skipped: 1 },
    { executed: 0 },
    ...[
      { cached: true },
      { engine: "vm" },
      { refusal: "somethings wrong" },
      { observation: null },
      ...[
        { engine: "vm" },
        { stop: "TimedOut" },
        { ran: 0 },
        { ran: true },
      ].map((o) => ({ observation: { ...observed, ...o } })),
    ].map((c) => ({ choices: [{ ...row, ...c }] })),
  ])
    assert.throws(
      () => testCount({ ...report, ...fields }),
      /every native test/,
    );
});
