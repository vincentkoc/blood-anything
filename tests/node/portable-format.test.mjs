import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { project } from "./fixture.mjs";
import { readContract } from "../../cli/portable.mjs";
import { digest } from "../../cli/system.mjs";

const valid = {
  schema: 1,
  format: "blood-anything/replay",
  scope: "recording",
  source_sha256: digest("source"),
  recording_sha256: digest("record"),
  types: ["i64"],
  result: "bool",
  int_range: null,
  tests: null,
  min_native_tests: 0,
  groups: { recorded: 1 },
  calls: [[23]],
  expected: [true],
};
const bytes = (doc) => JSON.stringify(doc) + "\n";
function reader(t) {
  const path = join(project(t).base, "sample.json");
  return (data) => {
    writeFileSync(path, data);
    return readContract(path, digest(data));
  };
}

test("even a matching digest cannot hide duplicate fields, rounded literals, encoding errors or truncated JSON", (t) => {
  const load = reader(t);
  const original = bytes(valid);
  assert.deepEqual(load(original), valid);
  for (const bad of [
    original.replace("23]]", "23.00000000000000001]]"),
    original.replace('"schema":1', '"schema":2,"schema":1'),
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(original)]),
    Buffer.from([255]),
    original.slice(0, -5),
  ])
    assert.throws(() => load(bad), /replay encoding/);
});

test("reject impossible contract shapes and malformed client pins before running code", (t) => {
  const load = reader(t);
  for (const patch of [
    { format: "custom" },
    { schema: 2 },
    { scope: "partial" },
    { types: [] },
    { types: ["double"] },
    { expected: [1] },
    { groups: { recorded: 0 } },
    { groups: { recorded: 2 } },
    { calls: [[23.5]] },
    { tests: [] },
    { min_native_tests: 1 },
    { scope: "gate", groups: { recorded: 1, fresh: 0, near: 0 } },
    { client: { "index.mjs": "modified" } },
    { properties: [] },
    { properties: { empty: "" } },
    {
      scope: "gate",
      groups: { recorded: 1, fresh: 0, near: 0 },
      client: { runner: "modified" },
    },
  ])
    assert.throws(
      () => load(bytes({ ...valid, ...patch })),
      JSON.stringify(patch),
    );
});
