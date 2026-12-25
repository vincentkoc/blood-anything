// Keep the formula usable by Homebrew without executing Node during tap discovery.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { release } from "../cli/toolchain/release.mjs";

const formula = readFileSync(
  new URL("../Formula/blood-anything.rb", import.meta.url),
  "utf8",
);
const pins = [
  ["on_macos", release("darwin", "arm64")],
  ["on_arm", release("linux", "arm64")],
  ["on_intel", release("linux", "x64")],
];
assert.equal(formula.match(/resource "blood" do/g)?.length, pins.length);
for (const [block, expected] of pins) {
  const start = formula.indexOf(block + " do");
  assert.notEqual(start, -1, "missing platform block " + block);
  const resource = formula
    .slice(start)
    .match(
      /resource "blood" do\s+url "([^"]+)"\s+sha256 "([a-f0-9]{64})"\s+end/,
    );
  assert.ok(resource, "missing toolchain resource for " + block);
  assert.equal(resource[1], expected.url, expected.target + " release");
  assert.equal(resource[2], expected.sha256, expected.target + " checksum");
}
const root = fileURLToPath(new URL("../", import.meta.url));
const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url)),
);
const lock = JSON.parse(
  readFileSync(new URL("../package-lock.json", import.meta.url)),
);
assert.equal(pkg.name, "@vincentkoc/blood-anything");
const skill = readFileSync(
  new URL("../skills/blood-anything/SKILL.md", import.meta.url),
  "utf8",
);
assert.deepEqual(
  skill.match(/^npm install\b.*$/gm),
  [`npm install --ignore-scripts ${pkg.name}`],
  "the skill must install the current scoped npm release locally without lifecycle scripts",
);
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
assert.match(pkg.version, versionPattern);
assert.equal(pkg.private, undefined);
assert.equal(pkg.license, "MIT");
assert.deepEqual(pkg.publishConfig, {
  access: "public",
  registry: "https://registry.npmjs.org/",
});
assert.equal(pkg.bin["blood-anything"], "bin/blood-anything.mjs");
assert.equal(pkg.exports, "./cli/bind.mjs");
assert.equal(lock.name, pkg.name);
assert.equal(lock.version, pkg.version);
assert.equal(lock.packages[""].name, pkg.name);
assert.equal(lock.packages[""].version, pkg.version);
assert.equal(lock.packages[""].license, pkg.license);
assert.match(
  readFileSync(new URL("../pyproject.toml", import.meta.url), "utf8"),
  new RegExp('^version = "' + pkg.version.replaceAll(".", "\\.") + '"$', "m"),
);
assert.match(formula, /license "MIT"/);
// The published stable archive stays pinned while the next candidate is prepared.
for (const field of ["url", "version", "sha256"]) {
  assert.equal(formula.match(new RegExp("^  " + field + " ", "gm"))?.length, 1);
}
const stable = formula.match(
  /^  url "([^"\n]+)"\n  version "([^"\n]+)"\n  sha256 "([a-f0-9]{64})"$/m,
);
assert.ok(stable, "missing stable formula pins");
assert.match(stable[2], versionPattern);
assert.equal(
  stable[1],
  `https://github.com/vincentkoc/blood-anything/releases/download/v${stable[2]}/blood-anything-${stable[2]}-source.tar.gz`,
);
assert.ok(
  formula.includes(
    '  head "https://github.com/vincentkoc/blood-anything.git", branch: "main"',
  ),
);

const license = readFileSync(new URL("../LICENSE", import.meta.url), "utf8");
assert.match(license, /^MIT License\n/);
assert.match(license, /Copyright \(c\) 2026 Vincent Koc/);

export function checkPackage(packed) {
  assert.equal(packed.name, pkg.name);
  assert.equal(packed.version, pkg.version);
  assert.equal(
    packed.filename,
    "vincentkoc-blood-anything-" + pkg.version + ".tgz",
  );
  const paths = packed.files.map(({ path }) => path);
  for (const file of [
    "LICENSE",
    "CHANGELOG.md",
    "README.md",
    "package.json",
    "bin/blood-anything.mjs",
    "cli/bind.mjs",
    "cli/bind.d.mts",
    "cli/rust/observer.rs.in",
    "blood_anything/drivers/runner.blood.in",
    "blood_anything/binding.mjs",
    "skills/blood-anything/SKILL.md",
    "skills/blood-anything/references/delivery.md",
    "docs/install.md",
    "examples/pricing.mjs",
  ]) {
    assert.ok(paths.includes(file), "missing package resource: " + file);
  }
  for (const path of paths) {
    assert.ok(
      !/(^|\/)(?:\.[^/]+|node_modules|tests|scripts|build|dist|__pycache__)(?:\/|$)/.test(
        path,
      ),
      "private or development output: " + path,
    );
    assert.ok(!/\.(?:log|tgz|pyc)$/.test(path), "generated output: " + path);
  }
  return packed;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const packed = JSON.parse(
    execFileSync("npm", ["pack", "--dry-run", "--ignore-scripts", "--json"], {
      cwd: root,
      encoding: "utf8",
    }),
  )[0];
  checkPackage(packed);
  console.log(
    "Checked scoped npm identity, public package resources, license and all native release pins.",
  );
}
