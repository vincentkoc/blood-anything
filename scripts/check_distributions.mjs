// Keep the formula usable by Homebrew without executing Node during tap discovery.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
console.log("Homebrew and the CLI agree on all Blood releases.");
