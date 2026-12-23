import { isDeepStrictEqual } from "node:util";
import { challenge } from "./challenge.mjs";
import { approved } from "./gate.mjs";
import { withObserver } from "./observe.mjs";
import { replay } from "./native.mjs";
import { readRows } from "./workspace.mjs";
import { integer } from "./probes.mjs";
import { ensure } from "./system.mjs";
import { batchSizes, measureSweep } from "./sweep.mjs";
import { paired } from "./paired.mjs";

export async function bench(dir, flags = {}) {
  const rounds = integer(flags.rounds ?? 5, "--rounds", 1, 31);
  const sizes =
    flags["batch-sizes"] === undefined
      ? null
      : batchSizes(flags["batch-sizes"]);
  const { report, calls, expected } = approved(dir);
  const rows = flags.cases ? readRows(flags.cases) : calls;
  let timing;
  const check = await challenge(
    dir,
    rows,
    ({ target, path, report: current }, answers) => {
      ensure(
        current.gate_id === report.gate_id,
        "gate changed before benchmark",
      );
      if (!flags.cases)
        ensure(
          isDeepStrictEqual(expected, answers),
          "answers differ from the approved sequence",
        );
      timing = withObserver(
        target.source,
        target.function,
        target,
        target.int_range,
        (batch) =>
          sizes
            ? measureSweep(
                {
                  original: batch,
                  native: (input) => replay(path, input, target.result),
                },
                rows,
                answers,
                sizes,
                rounds,
              )
            : paired(
                {
                  original: () => batch(rows),
                  native: () => replay(path, rows, target.result),
                },
                answers,
                rounds,
              ),
      );
    },
  );
  if (check.status !== "PASS") return check;
  const { target, report: after } = approved(dir);
  ensure(after.gate_id === report.gate_id, "gate changed during benchmark");
  return {
    schema: 1,
    mode: "bench",
    int_range: target.int_range,
    status: "PASS",
    language: target.language,
    source_runtime: report.runtime,
    compiler: report.compiler,
    gate_id: report.gate_id,
    inputs: flags.cases ? "custom" : "approved",
    ...timing,
    scope:
      "Median milliseconds per serial batch, including process startup, validation in each driver and transport. Both builds and one warm-up pair per size excluded. Measure the actual application separately." +
      (sizes
        ? " Batches cycle through the same ordered inputs as needed. A sustained win requires at least two consecutive sizes through the largest tested, three or more pairs, a lower median and a majority of paired wins at each."
        : ""),
  };
}
export const benchCommands = {
  bench: [
    "DIR",
    "Measure checked serial batches on both sides",
    {
      "batch-sizes": {
        type: "string",
        description:
          "Compare 2–10 increasing sizes from 1 to 10000, e.g. 1,10,100",
      },
      rounds: {
        type: "string",
        description: "Number of measured pairs (default 5, range 1–31)",
      },
      cases: {
        type: "string",
        description:
          "Check and time these calls instead of the full approved sequence",
      },
    },
    ([dir], flags) => bench(dir, flags),
  ],
};
