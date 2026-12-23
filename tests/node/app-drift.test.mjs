import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";
import { app } from "../../cli/app/main.mjs";
import { render } from "../../cli/main.mjs";
import { save, root } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

test("application drift cannot rebaseline a changed command or reinstate a previously rejected approval", async (t) => {
  const { base, dir } = project(t);
  const src = join(base, "app");
  cpSync(join(root, "examples/app"), src, { recursive: true });
  const source = join(src, "greeter.py"),
    file = join(src, "cli.json");
  const good = readFileSync(source, "utf8");
  await app(["record", file, dir]);
  const baseline = readFileSync(join(dir, "app.json"));
  const flags = { package: join(src, "blood") };
  await app(["gate", dir], flags);
  await assert.rejects(app(["drift", dir], flags), /drift/);
  const ok = await app(["drift", dir]);
  assert.equal(ok.matched, 5);
  assert.equal(ok.source_changed, false);
  writeFileSync(source, good.replace("hello", "hello again"));
  const changed = await app(["drift", dir]);
  assert.equal(changed.status, "FAIL");
  assert.equal(changed.source_changed, true);
  assert.equal(changed.first_mismatch.offset, 5);
  assert.equal(changed.requires_gate, true);
  assert.match(render(changed), /Delivery blocked/);
  assert.deepEqual(readFileSync(join(dir, "app.json")), baseline);
  writeFileSync(source, good);
  assert.equal((await app(["drift", dir])).requires_gate, true);
  const dest = join(base, "release");
  await assert.rejects(app(["export", dir, dest]), /source check failed/);
  await app(["gate", dir], flags);
  assert.equal((await app(["export", dir, dest])).matched, 5);
});

test("HTTP drift makes just one request per case and uses the original header rules", async (t) => {
  const { base, dir } = project(t);
  let visits = 0;
  const server = createServer((req, res) => {
    res.setHeader("X-Cost", ++visits === 1 ? "one" : "two");
    res.end("same");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const file = join(base, "cases.json");
    save(file, {
      kind: "http",
      port: server.address().port,
      compare_headers: ["X-Cost"],
      cases: [{ path: "/" }],
    });
    await app(["record", file, dir]);
    const result = await app(["drift", dir]);
    assert.equal(visits, 2);
    assert.equal(result.status, "FAIL");
    assert.equal(result.source_changed, null);
    assert.deepEqual(result.first_mismatch, {
      case: 1,
      field: "headers",
      names: ["x-cost"],
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
