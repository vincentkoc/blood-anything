import { test } from "node:test";
import assert from "node:assert/strict";
import { outcomeControls } from "../../cli/rust/controls.mjs";
import { scratchAsync } from "../../cli/system.mjs";

test("typed result controls classify wrong tags, payloads and panics separately", async () => {
  const outcomes = new Map();
  await scratchAsync((dir) =>
    outcomeControls(dir, (label, success) => outcomes.set(label, success)),
  );
  assert.equal(outcomes.size, 6);
  assert.ok(outcomes.get("ignored eager error"));
  for (const [label, ok] of outcomes) assert.equal(ok, true, label);
});
