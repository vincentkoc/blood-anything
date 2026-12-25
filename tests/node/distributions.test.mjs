import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { root, scratch } from "../../cli/system.mjs";

const candidate = JSON.parse(readFileSync(join(root, "package.json"))).version;

function checkCandidate(change) {
  return scratch((base) => {
    for (const file of [
      "scripts/check_distributions.mjs",
      "skills/blood-anything/SKILL.md",
      "cli/toolchain/release.mjs",
      "cli/system.mjs",
      "Formula/blood-anything.rb",
      "package.json",
      "package-lock.json",
      "pyproject.toml",
      "LICENSE",
    ]) {
      const target = join(base, file);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(root, file), target);
    }
    change?.((file, transform) => {
      const target = join(base, file);
      writeFileSync(target, transform(readFileSync(target, "utf8")));
    });
    const script = pathToFileURL(join(base, "scripts/check_distributions.mjs"));
    return spawnSync(
      process.execPath,
      ["--input-type=module", "-e", `import ${JSON.stringify(script.href)}`],
      {
        encoding: "utf8",
        timeout: 10000,
      },
    );
  });
}

test("candidate metadata can advance while the stable formula remains published", () => {
  const checked = checkCandidate((edit) => {
    for (const file of [
      "package.json",
      "package-lock.json",
      "pyproject.toml",
    ]) {
      edit(file, (text) => text.replaceAll(`"${candidate}"`, '"99.99.99"'));
    }
  });
  assert.equal(checked.status, 0, checked.stderr);
});

test("distribution checks reject inconsistent metadata, skill installs and stable pins", async (t) => {
  for (const [name, file, transform] of [
    [
      "stale skill revision",
      "skills/blood-anything/SKILL.md",
      (text) =>
        text.replace(
          "npm install --ignore-scripts @vincentkoc/blood-anything",
          "npm install --ignore-scripts github:vincentkoc/blood-anything#v0.1.1",
        ),
    ],
    [
      "skill enables lifecycle scripts",
      "skills/blood-anything/SKILL.md",
      (text) => text.replace("npm install --ignore-scripts", "npm install"),
    ],
    [
      "lock version drift",
      "package-lock.json",
      (text) =>
        text.replace(`"version": "${candidate}"`, '"version": "99.99.99"'),
    ],
    [
      "invalid version",
      "package.json",
      (text) =>
        text.replace(`"version": "${candidate}"`, '"version": "01.1.1"'),
    ],
    [
      "stable URL version drift",
      "Formula/blood-anything.rb",
      (text) => text.replace(/^  version "[^"]+"/m, '  version "99.99.99"'),
    ],
    [
      "invalid stable checksum",
      "Formula/blood-anything.rb",
      (text) => text.replace(/(^  sha256 ")[a-f0-9]{64}/m, "$1invalid"),
    ],
    [
      "duplicate stable URL",
      "Formula/blood-anything.rb",
      (text) => text.replace(/(^  url .+$)/m, "$1\n$1"),
    ],
    [
      "compiler pin drift",
      "Formula/blood-anything.rb",
      (text) =>
        text.replace(
          "7cbb55dae59d7224e2d1fb1c6a204a4d360105c258f7a8a0e463637ced922128",
          "0".repeat(64),
        ),
    ],
  ]) {
    await t.test(name, () => {
      const checked = checkCandidate((edit) => edit(file, transform));
      assert.equal(checked.status, 1, checked.stderr);
      assert.match(checked.stderr, /AssertionError/);
    });
  }
});
