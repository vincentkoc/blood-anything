import { test } from "node:test";
import assert from "node:assert/strict";
import { toolchain } from "../../cli/toolchain/install.mjs";
import { render } from "../../cli/main.mjs";
test("the compiler's own guide remains available without a global blood command", async () => {
  const list = await toolchain(["guide", "list"]);
  assert(list.topics.some((t) => t.id === "testing"));
  assert.match(render(list), /ownership/);
  assert.equal((await toolchain(["guide"])).topic, "overview");
  for (const { id } of list.topics) {
    const page = await toolchain(["guide", id]);
    assert.equal(page.topic, id);
    assert.ok(page.text.length > 20);
  }
  const std = await toolchain(["guide", "std"]);
  assert.match(render(std), /std[.]text/);
  for (const t of ["--version", "../std", "not-a-topic"])
    await assert.rejects(toolchain(["guide", t]));
  await assert.rejects(
    toolchain(["guide", "std"], { archive: "file" }),
    /archive/,
  );
});
