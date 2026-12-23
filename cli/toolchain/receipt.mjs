import { ensure } from "../system.mjs";

function executed(test) {
  const observation = test?.observation;
  return (
    test?.engine === "native" &&
    test.cached === false &&
    test.refusal === "" &&
    observation?.engine === "native" &&
    observation.stop === "Complete" &&
    Number.isSafeInteger(observation.ran) &&
    observation.ran > 0
  );
}

export function testCount(report) {
  ensure(
    report?.ok === true &&
      report.requested_engine === "native" &&
      report.exit_code === 0 &&
      Number.isSafeInteger(report.picked) &&
      report.picked > 0 &&
      report.picked === report.executed &&
      report.executed === report.passed &&
      ["cached", "skipped", "refused", "omitted", "failed"].every(
        (k) => report[k] === 0,
      ) &&
      Array.isArray(report.choices) &&
      report.choices.length === report.picked &&
      report.choices.every(executed),
    "expected every native test to run and pass",
  );
  return report.passed;
}
