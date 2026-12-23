import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { withObserver } from "../../cli/observe.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { root } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

for (const ext of ["rs", "go", "mjs"]) {
  test(
    "prepared " +
      ext +
      " batches validate each call and keep their own envelopes",
    async () => {
      const name = ext === "go" ? "Shipping" : "shipping";
      const path = join(root, "examples/pricing." + ext);
      const { shape } = await inspectFile(path, name, "i64,bool->i64");
      withObserver(path, name, shape, [0, 10000], (batch) => {
        assert.deepEqual(batch([[5000, false]]), [0]);
        assert.throws(() => batch([[-1, true]]), /outside recorded/);
        assert.throws(() => batch([[1, 1]]), /bool/);
        assert.deepEqual(
          batch([
            [4, false],
            [5000, false],
          ]),
          [795, 0],
        );
      });
    },
  );
}
test("reused drivers still execute in fresh processes", (t) => {
  const { src } = project(
    t,
    "let counter=0; export function f(x){return ++counter}",
    "count.mjs",
  );
  withObserver(src, "f", { types: ["i64"], result: "i64" }, null, (batch) => {
    assert.deepEqual(batch([[1], [2]]), [1, 2]);
    assert.deepEqual(batch([[3]]), [1]);
  });
});
