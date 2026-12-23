import { isDeepStrictEqual } from "node:util";
import { challenge } from "./challenge.mjs";
import { approved } from "./gate.mjs";
import { withObserver } from "./observe.mjs";
import { replay } from "./native.mjs";
import { readRows } from "./workspace.mjs";
import { integer } from "./probes.mjs";
import { ensure } from "./system.mjs";
import { paired } from "./paired.mjs";

export async function bench(dir, flags = {}) {
  const rounds = integer(flags.rounds ?? 5, "--rounds", 1, 31);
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
          paired(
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
    status: "PASS",
    language: target.language,
    source_runtime: report.runtime,
    compiler: report.compiler,
    gate_id: report.gate_id,
    inputs: flags.cases ? "custom" : "approved",
    ...timing,
    scope:
      "Median milliseconds per serial batch, including process startup, validation in each driver and transport. Both builds and one warm-up pair excluded. Measure the actual application separately.",
  };
}
export const benchCommands = {
  bench: [
    "DIR",
    "Measure checked serial batches on both sides",
    {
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
