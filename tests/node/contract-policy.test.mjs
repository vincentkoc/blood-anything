import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fixture } from "./fixture.mjs";
import { gate } from "../../cli/gate.mjs";
import { contract } from "../../cli/portable.mjs";
import { root } from "../../cli/system.mjs";

const strict = { "require-gate": true, "require-full-range": true };
test("checking jobs can require gate evidence without reading the candidate first", async (t) => {
  const { base, dir } = await fixture(t);
  const file = join(base, "private.json");
  await assert.rejects(contract(["save", dir, file], strict), /passing gate/);
  assert(!existsSync(file));
  const { sha256 } = await contract(["save", dir, file], {
    "require-full-range": true,
  });
  const flags = { sha256, ...strict };
  await assert.rejects(contract(["inspect", file], flags), /passing gate/);
  await assert.rejects(
    contract(["check", file, join(base, "missing")], flags),
    /passing gate/,
  );
  await assert.rejects(
    contract(["client", file, join(base, "missing")], flags),
    /passing gate/,
  );
  await assert.rejects(
    contract(["inspect", file], { ...flags, sha256: "a".repeat(64) }),
    /digest differs/,
  );
  const call = spawnSync(
    process.execPath,
    [
      join(root, "bin", "blood-anything.mjs"),
      "contract",
      "check",
      file,
      "missing",
      "--sha256",
      sha256,
      "--require-gate",
      "--require-full-range",
      "--json",
    ],
    { encoding: "utf8", cwd: base },
  );
  assert.equal(call.status, 2);
  assert.match(JSON.parse(call.stdout).error, /passing gate/);
});

test("an exact restricted gate may pass one review and fail a full-range job", async (t) => {
  const { base, dir } = await fixture(t, undefined, { "int-range": "-1..1" });
  await gate(dir, { count: 2, seed: 7 });
  const path = join(base, "restricted.json");
  await assert.rejects(
    contract(["save", dir, path], strict),
    /restricted integer inputs/,
  );
  assert(!existsSync(path));
  const { sha256 } = await contract(["save", dir, path], {
    "require-gate": true,
  });
  assert.equal(
    (await contract(["inspect", path], { sha256, "require-gate": true })).scope,
    "gate",
  );
  for (const args of [
    ["inspect", path],
    ["check", path, "missing"],
    ["client", path, "missing"],
  ])
    await assert.rejects(
      contract(args, { sha256, ...strict }),
      /restricted integer inputs/,
    );
});

test("full wire range still permits sampled evidence and never produces approval", async (t) => {
  const { base, dir } = await fixture(t, undefined, {
    "int-range": "-2147483648..2147483647",
  });
  const live = await gate(dir, { seed: 12, count: 3 });
  const path = join(base, "sample.json");
  const { sha256 } = await contract(["save", dir, path], strict);
  const result = await contract(["check", path, join(dir, "port.blood")], {
    sha256,
    ...strict,
  });
  assert.equal(result.status, "PASS");
  assert.equal(result.matched, live.total);
  assert(result.total < live.domain_size);
  assert.equal(result.approval, false);
});
