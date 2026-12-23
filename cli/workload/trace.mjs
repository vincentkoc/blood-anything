import { inputs, results } from "../contract.mjs";
import { ensure } from "../system.mjs";

// Capture observations before JSON can erase -0 or turn a nonfinite number into null.
export function trace(limit = 10000) {
  const rows = [],
    answers = [];
  let started = 0,
    invalid = null;
  return {
    apply(fn, self, args) {
      started++;
      if (started > limit) invalid = "workload call limit exceeded";
      let answer;
      try {
        answer = Reflect.apply(fn, self, args);
      } catch (error) {
        invalid = "workload includes a thrown call";
        throw error;
      }
      if (!invalid) {
        try {
          inputs([args]);
          results([answer], 1);
          rows.push(args);
          answers.push(answer);
        } catch {
          invalid = "workload uses values outside the scalar contract";
        }
      }
      return answer;
    },
    finish() {
      ensure(!invalid, invalid);
      ensure(
        started > 0 && started === rows.length,
        "workload did not make complete calls to the named export",
      );
      inputs(rows);
      results(answers, rows.length);
      return [rows, answers];
    },
  };
}
