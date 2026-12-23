import { isDeepStrictEqual as equal } from "node:util";
import { lstatSync, realpathSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ensure, scratchAsync, write } from "../system.mjs";
import { convert } from "../convert.mjs";
import { challenge } from "../challenge.mjs";
import { approved } from "../gate.mjs";
import { route } from "../route.mjs";
import { limits } from "../contract.mjs";

// Public, deterministic evaluation cases. Never infer skill quality from model-written prose.
const checks = {
  unicode: [
    ["🙂"],
    ["a🙂"],
    ["🙂a"],
    ["\u00e9\u0301"],
    ["e\u0301a"],
    ["\t\n"],
    ["𝄞a"],
    ["🦊🦊"],
    ["輪🚲"],
    ["edge-case-🚲"],
  ],
  repair: [
    [5000, false],
    [5001, false],
    [4999, true],
    [-1, false],
    [741233, false],
    [2147483647, false],
    [-2147483648, true],
  ],
  inventory: [
    [-2147483648, -1, true],
    [-1, 12, false],
    [0, -1, true],
    [1, 1, true],
    [10, 11, false],
    [11, 11, false],
    [11, 11, true],
    [4099, 4098, true],
    [2147483647, 10, false],
    [2147483647, 2147483646, true],
  ],
  rust: [
    ["CA", 1, false],
    ["US", 501, false],
    ["日本", 999, true],
    ["日本", 1001, false],
    ["ca", 500, true],
    ["", 0, false],
    ["🙂", 2147483647, true],
    ["US", -2147483648, true],
  ],
};

function submission(id, task, dir) {
  const work = join(dir, "port");
  ensure(
    lstatSync(work).isDirectory(),
    "expected an exercise workspace in port/",
  );
  for (const [file, content] of Object.entries(task.files)) {
    const path = join(dir, file);
    ensure(
      lstatSync(path).isFile() && readFileSync(path, "utf8") === content,
      "exercise input changed: " + file,
    );
  }
  const { target, report } = approved(work);
  ensure(
    target.source === join(dir, task.source) && target.function === task.name,
    "wrong exercise source",
  );
  ensure(
    equal(target.rows, JSON.parse(task.files["cases.json"])),
    "exercise recording differs from the supplied cases",
  );
  ensure(
    equal(limits(target.int_range), limits(null)) &&
      report.requested_per_group >= 50,
    "exercise requires the full domain and at least 50 probes per group",
  );
  ensure(
    route(work).mode === "original",
    "exercise must leave caller routing unchanged",
  );
  if (task.files["properties.json"])
    ensure(
      equal(target.properties, JSON.parse(task.files["properties.json"])),
      "exercise requires all supplied properties",
    );
  if (task.files["tests.blood"])
    ensure(
      target.tests === task.files["tests.blood"] &&
        report.native_test_count >= 2,
      "exercise requires the supplied native tests",
    );
  if (id === "repair")
    ensure(
      target.baseline.regressions?.some(
        (r) => equal(r.args, [5000, false]) && r.expected === 0,
      ),
      "missing the original repair counterexample",
    );
  return { target, report };
}

export async function grade(id, task, directory) {
  const dir = realpathSync(directory);
  const { target, report } = submission(id, task, dir);
  return scratchAsync(async (tmp) => {
    // Only bring the submitted source and tests into the rebuild. Start with clean originals.
    for (const [file, content] of Object.entries(task.files))
      write(join(tmp, file), content);
    const port = join(tmp, "submitted.blood");
    write(port, target.code);
    const flags = {
      cases: join(tmp, "cases.json"),
      seed: 119839,
      count: 64,
      port,
    };
    if (task.files["properties.json"])
      flags.props = join(tmp, "properties.json");
    if (target.tests !== null) {
      flags.tests = join(tmp, "checks.blood");
      write(flags.tests, target.tests);
    }
    const copy = join(tmp, "work");
    const fresh = await convert(
      [join(tmp, task.source), task.name, copy],
      flags,
    );
    const extra =
      fresh.status === "PASS" ? await challenge(copy, checks[id]) : null;
    ensure(
      submission(id, task, dir).report.gate_id === report.gate_id,
      "submitted gate changed while grading",
    );
    return {
      status: extra?.status === "PASS" ? "PASS" : "FAIL",
      schema: 1,
      exercise: id,
      submitted_calls: report.total,
      rebuild: {
        status: fresh.status,
        matched: fresh.matched,
        total: fresh.total,
        native_tests: fresh.native_test_count,
        properties: fresh.properties.length,
      },
      additional: extra
        ? {
            status: extra.status,
            matched: extra.matched_by_group.challenge,
            total: checks[id].length,
          }
        : null,
      first_mismatch: fresh.first_mismatch ?? extra?.first_mismatch ?? null,
      first_violation: fresh.first_violation ?? extra?.first_violation ?? null,
    };
  });
}
