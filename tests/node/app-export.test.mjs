import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  chmodSync,
  cpSync,
  readdirSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { app } from "../../cli/app/main.mjs";
import { root, run } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

test("app export requires a current package receipt and copies only the exact native app", async (t) => {
  const { base, dir } = project(t);
  const src = join(base, "src"),
    out = join(base, "out");
  cpSync(join(root, "examples/app"), src, { recursive: true });
  await app(["record", join(src, "cli.json"), dir]);
  const pass = await app(["gate", dir], { package: join(src, "blood") });
  const result = await app(["export", dir, out]);
  assert.equal(result.binary_sha256, pass.binary_sha256);
  assert.deepEqual(readdirSync(out).sort(), ["app", "contract.json"]);
  const target = join(dir, ".blood", "app"),
    bytes = readFileSync(target);
  chmodSync(target, 0o600);
  await assert.rejects(
    app(["export", dir, join(base, "not-executable")]),
    /execution permission/,
  );
  chmodSync(target, 0o700);
  writeFileSync(target, "wrong");
  await assert.rejects(
    app(["export", dir, join(base, "another")]),
    /evidence changed/,
  );
  writeFileSync(target, bytes);
  await app(["gate", dir], { binary: target });
  await assert.rejects(
    app(["export", dir, join(base, "other")]),
    /package gate/,
  );
  rmSync(src, { recursive: true });
  rmSync(dir, { recursive: true });
  assert.equal(run(join(out, "app"), ["世界"]).toString(), "hello, 世界!\n");
});
