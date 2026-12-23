import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { prepare, record, recording, load } from "../../cli/workspace.mjs";
import { unchanged } from "../../cli/compare.mjs";
import { gate } from "../../cli/gate.mjs";
import { bind } from "../../cli/bind.mjs";
import { switchRoute } from "../../cli/route.mjs";
import { obligations } from "../../cli/obligations.mjs";
import { summary } from "../../cli/agent/summary.mjs";
import { exercise } from "../../cli/agent/exercises.mjs";
import { convert } from "../../cli/convert.mjs";
import {
  recordApp,
  loadApp,
  appSample,
  checkOriginal,
} from "../../cli/app/record.mjs";
import { save } from "../../cli/system.mjs";

function aliases(t, createThroughLink) {
  const { base } = project(t);
  const parent = join(realpathSync(base), "actual");
  const physical = join(parent, "project");
  const links = join(realpathSync(base), "links", "deep");
  const alias = join(links, "actual", "project");
  mkdirSync(physical, { recursive: true });
  mkdirSync(links, { recursive: true });
  symlinkSync(parent, join(links, "actual"), "dir");
  return {
    physical,
    create: createThroughLink ? alias : physical,
    use: createThroughLink ? physical : alias,
  };
}

for (const createThroughLink of [true, false]) {
  const direction = createThroughLink
    ? "alias to physical"
    : "physical to alias";
  test(`workspace references and native consumers survive ${direction} paths`, async (t) => {
    const { physical, create, use } = aliases(t, createThroughLink);
    const code = "export const fee=(n:number):boolean=>n>=0;\n";
    writeFileSync(join(create, "source.mts"), code);
    const workload = 'import {fee} from "./source.mts"; fee(2); fee(-1);\n';
    writeFileSync(join(create, "run.mts"), workload);
    const destination = join(create, "ports", "nested", "work");
    const dir = join(use, "ports", "nested", "work");
    const { trace, report } = await prepare(
      [join(create, "source.mts"), "fee", destination],
      {
        "from-tests": join(create, "run.mts"),
        draft: true,
      },
    );
    assert.equal(report.directory, destination);
    assert.equal((await record(dir, trace)).directory, dir);
    for (const path of [destination, dir]) {
      const target = load(path);
      assert.equal(target.dir, path);
      assert.equal(target.source, join(physical, "source.mts"));
      assert.deepEqual(target.expected, [true, false]);
      await unchanged(target);
    }
    const pass = await gate(dir, { seed: 3, count: 2 });
    assert.equal(pass.status, "PASS");
    assert.equal(
      (await obligations([use], { workspaces: dir })).counts.tested,
      1,
    );
    assert.equal((await summary([use], { workspaces: dir })).stages.passed, 1);
    const fee = await bind(join(use, "source.mts"), "fee", dir);
    switchRoute(destination, "native");
    assert.equal(fee(3), true);
    assert.equal(fee(-3), false);
    writeFileSync(join(use, "run.mts"), workload + "// changed\n");
    assert.throws(() => load(destination), /workload changed/);
    writeFileSync(join(use, "run.mts"), workload);
    writeFileSync(join(use, "source.mts"), code + "// changed\n");
    assert.throws(() => load(dir), /source changed/);
    unlinkSync(join(use, "source.mts"));
    assert.deepEqual(recording(dir).meta.expected, [true, false]);
    assert.throws(() => load(dir));
  });

  test(`exercise grading accepts ${direction} workspace paths`, async (t) => {
    const { create, use } = aliases(t, createThroughLink);
    const created = join(create, "exercise"),
      used = join(use, "exercise");
    await exercise(["start", "unicode", created]);
    assert.equal(
      (
        await convert(
          [join(created, "label.mts"), "accepts", join(created, "port")],
          {
            cases: join(created, "cases.json"),
            seed: 31,
            count: 50,
          },
        )
      ).status,
      "PASS",
    );
    assert.equal((await exercise(["grade", "unicode", used])).status, "PASS");
  });

  test(`application manifests survive ${direction} workspace paths`, async (t) => {
    const { physical, create, use } = aliases(t, createThroughLink);
    writeFileSync(join(create, "app.mts"), "console.log('verified');\n");
    save(join(create, "cases.json"), {
      kind: "cli",
      command: [process.execPath, "app.mts"],
      cases: [{}],
    });
    const destination = join(create, "ports", "nested", "app");
    const dir = join(use, "ports", "nested", "app");
    assert.equal(
      (await recordApp(join(create, "cases.json"), destination)).directory,
      destination,
    );
    for (const path of [destination, dir]) {
      const target = loadApp(path);
      assert.equal(target.dir, path);
      assert.equal(target.cwd, physical);
      await checkOriginal(target);
    }
    writeFileSync(join(use, "app.mts"), "console.log('changed');\n");
    await assert.rejects(checkOriginal(loadApp(dir)), /source changed/);
    unlinkSync(join(use, "cases.json"));
    assert.equal(appSample(dir).expected.length, 1);
    assert.throws(() => loadApp(dir));
  });
}
