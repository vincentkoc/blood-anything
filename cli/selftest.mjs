import { contract, readContract } from "./portable.mjs";
import { bundle } from "./deliver.mjs";
import { outcomeControls } from "./rust/controls.mjs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { root, scratchAsync } from "./system.mjs";
import { prepare, record } from "./workspace.mjs";
import { gate, approved } from "./gate.mjs";
import { diagnose } from "./compare.mjs";
import { canary } from "./canary.mjs";
import { pricing, languages as supported } from "./demo-files.mjs";
import { decode } from "./native.mjs";

const sample = (path) => join(root, "examples", path);

export function expectedError(action, rule) {
  try {
    action();
  } catch (e) {
    return rule.test(e.message);
  }
  return false;
}

function change(file, data, verify) {
  const before = readFileSync(file);
  try {
    writeFileSync(file, data);
    return verify();
  } finally {
    writeFileSync(file, before);
  }
}

async function offlineControls(base, dir, check) {
  const captured = join(base, "contract.json");
  const client = join(base, "exported");
  const { sha256 } = await contract(["save", dir, captured]);
  bundle(dir, client);
  const approvedClient = await contract(["client", captured, client], {
    sha256,
  });
  check(
    "independent client replay",
    approvedClient.status === "PASS" &&
      approvedClient.matched === 27 &&
      approvedClient.approval === false,
  );
  check(
    "altered offline evidence",
    change(captured, "{}", () =>
      expectedError(() => readContract(captured, sha256), /digest differs/),
    ),
  );
  const wrong = await contract(["check", captured, sample("wrong.blood")], {
    sha256,
  });
  check(
    "offline threshold mismatch",
    wrong.status === "FAIL" &&
      wrong.matched === 26 &&
      wrong.mismatch?.group === "near" &&
      wrong.approval === false,
  );
}

async function drill(base, language, controls) {
  const { source, name } = pricing(language);
  const src = join(base, source),
    dir = join(base, "work");
  copyFileSync(sample(source), src);
  const { trace } = await prepare(
    [src, name, dir],
    { cases: sample("cases.json") },
    true,
  );
  await record(dir, trace);
  const path = (file) => join(dir, file);
  const check = (scenario, ok) =>
    controls.push({ language, scenario, passed: ok === true });
  if (language === "rust") await outcomeControls(base, check);
  const opts = { seed: 42, count: 12 };
  const code = readFileSync(path("port.blood"));
  const pass = await gate(dir, opts);
  check(
    "correct implementation",
    pass.status === "PASS" && pass.total === 27 && pass.matched === 27,
  );
  check("altered answers", canary([dir]).rejected === 27);
  if (language === "javascript") {
    await offlineControls(base, dir, check);
    const corrupt = (file, data, rule) =>
      change(path(file), data, () => expectedError(() => approved(dir), rule));
    check(
      "edited original",
      change(src, "// drift", () =>
        expectedError(() => approved(dir), /source changed/),
      ),
    );
    check(
      "edited implementation",
      corrupt("port.blood", "// drift", /port_sha256 changed/),
    );
    check(
      "edited recording",
      corrupt("record.json", "{}", /recording or bridge changed/),
    );
    check(
      "dropped cases",
      corrupt("cases.json", "[[5,true]]", /cases changed/),
    );
    check(
      "changed cases",
      corrupt(
        "cases.json",
        "[[4998,false],[7500,false],[0,true]]",
        /cases changed/,
      ),
    );
    check(
      "changed binary",
      corrupt(".blood/runner", "wrong", /runner changed/),
    );
    check(
      "lost probe answers",
      corrupt(
        ".blood/probes.json",
        '{"calls":[[0,true]],"expected":[0]}',
        /probes or answers changed/,
      ),
    );
    check(
      "interrupted approval",
      corrupt("gate.json", '{"status":"RUNNING"}', /not passed/),
    );
    check(
      "empty result stream",
      expectedError(() => decode(Buffer.alloc(0), 1, "i64"), /incomplete/),
    );
    check(
      "dropped result",
      expectedError(
        () => decode(Buffer.from("1\n"), 2, "i64"),
        /one native output/,
      ),
    );
    check(
      "wrong result type",
      expectedError(() => decode(Buffer.from("false\n"), 1, "i64"), /integral/),
    );
    check(
      "malformed UTF-8",
      expectedError(
        () => decode(Buffer.from([255, 10]), 1, "str"),
        /encoded data|encoding utf-8/i,
      ),
    );
    writeFileSync(
      path("port.blood"),
      "pub fn port(x: i64, member: bool) -> i64 { if x == 4999 && !member { 795 } else { 0 } }",
    );
    const memorized = await gate(dir, opts);
    check(
      "memorized answers",
      memorized.status === "FAIL" &&
        memorized.matched_by_group.recorded === 3 &&
        ["fresh", "near"].includes(memorized.first_mismatch?.group),
    );
  }
  copyFileSync(sample("wrong.blood"), path("port.blood"));
  const baseline = await diagnose(dir, "diff");
  check(
    "boundary fault survives examples",
    baseline.status === "PASS" && baseline.matched === 3,
  );
  const fail = await gate(dir, opts);
  check(
    "inclusive boundary",
    fail.status === "FAIL" &&
      fail.first_mismatch?.group === "near" &&
      isDeepStrictEqual(fail.first_mismatch?.args, [5000, false]),
  );
  check(
    "failed recheck blocks reuse",
    expectedError(() => approved(dir), /not passed/),
  );
  writeFileSync(path("port.blood"), code);
  const repaired = await gate(dir, opts);
  check(
    "approved repair",
    repaired.status === "PASS" &&
      approved(dir).report.gate_id === repaired.gate_id,
  );
}

export async function selftest(_, flags = {}) {
  const checks = [];
  const languages = flags.all ? supported : ["javascript"];
  for (const language of languages) {
    try {
      await scratchAsync((dir) => drill(dir, language, checks));
    } catch (error) {
      checks.push({
        language,
        scenario: "complete native drill",
        passed: false,
        error: error.message,
      });
    }
  }
  const passed = checks.filter((c) => c.passed).length;
  return {
    status: passed === checks.length ? "PASS" : "FAIL",
    passed,
    total: checks.length,
    checks,
    languages,
  };
}

export const selftestCommands = {
  selftest: [
    "",
    "Run a correct port and planted failures in a disposable workspace",
    {
      all: {
        type: "boolean",
        description: "Require complete drills for all six source runtimes",
      },
    },
    selftest,
  ],
};
