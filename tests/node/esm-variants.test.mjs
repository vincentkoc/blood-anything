import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { project } from "./fixture.mjs";
import { workload } from "../../cli/observe.mjs";

test("a cache-busted import cannot silently drop some calls from an otherwise valid trace", (t) => {
  const { base, src } = project(t, "export const fee=x=>x", "price.mjs");
  const script = join(base, "test.mjs");
  for (const suffix of ["?second", "#custom"]) {
    writeFileSync(
      script,
      'import {fee} from "./price.mjs"; fee(1); (await import("./price.mjs' +
        suffix +
        '")).fee(2);',
    );
    assert.throws(
      () => workload(script, src, "fee"),
      /multiple module identities/,
    );
  }
});
