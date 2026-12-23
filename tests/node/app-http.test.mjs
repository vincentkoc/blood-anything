import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { join } from "node:path";
import { app } from "../../cli/app/main.mjs";
import { validate } from "../../cli/app/cases.mjs";
import { project } from "./fixture.mjs";
import { save } from "../../cli/system.mjs";

export async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return server.address().port;
}
test("HTTP records loopback-only bytes and repeated headers without following redirects", async (t) => {
  let changed = false,
    visits = 0;
  const handler = (candidate) => (req, res) => {
    const chunks = [];
    req.on("data", (b) => chunks.push(b));
    req.on("end", () => {
      visits++;
      res.setHeader("X-Test", ["a", candidate && changed ? "c" : "b"]);
      if (req.url === "/redirect") {
        res.writeHead(302, { Location: "/unexpected" });
        res.end();
      } else res.end(Buffer.concat(chunks));
    });
  };
  const port = await listen(t, handler(false)),
    candidate = await listen(t, handler(true));
  const { base, dir } = project(t),
    file = join(base, "http.json");
  const spec = {
    kind: "http",
    port,
    compare_headers: ["Location", "X-Test"],
    cases: [
      { path: "/redirect" },
      {
        path: "/submit?a=1",
        body: "猫",
        method: "POST",
        headers: { "Content-Type": "text/plain" },
      },
    ],
  };
  save(file, spec);
  await app(["record", file, dir]);
  assert.equal(visits, 2);
  const pass = await app(["gate", dir], { port: String(candidate) });
  assert.equal(pass.status, "PASS");
  assert.equal(visits, 6);
  changed = true;
  const replay = await app(["replay", dir], { port: String(candidate) });
  assert.equal(replay.status, "FAIL");
  assert.deepEqual(replay.first_mismatch, {
    case: 1,
    field: "headers",
    names: ["x-test"],
  });
  await assert.rejects(app(["gate", dir], { port: String(port) }), /differ/);
  for (const row of [
    { path: "//elsewhere" },
    { path: "/a b" },
    { path: "/a#b" },
    { path: "/", headers: { Host: "other" } },
    { path: "/", headers: { X: "a\nb" } },
    { path: "/", method: "TRACE" },
  ])
    assert.throws(() => validate({ ...spec, cases: [row] }));
});
