import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { app } from "../../cli/app/main.mjs";
import { serve } from "../../cli/app/server.mjs";
import { root, save } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

test("the shipped Blood HTTP application matches a real server and replays after shutdown", async (t) => {
  const { base, dir } = project(t);
  const original = createServer((req, res) => {
    const healthy = req.url === "/health";
    res.writeHead(healthy ? 200 : 404, { "Content-Type": "text/plain" });
    res.end(healthy ? "ready" : "missing");
  });
  original.listen(0, "127.0.0.1");
  await once(original, "listening");
  t.after(() => {
    if (original.listening) original.close();
  });
  const file = join(base, "http.json");
  save(file, {
    kind: "http",
    port: original.address().port,
    cases: [{ path: "/health" }, { path: "/missing" }],
  });
  await app(["record", file, dir]);
  const report = await app(["gate", dir], {
    package: join(root, "examples/app/http"),
  });
  assert.equal(report.matched, 2, JSON.stringify(report));
  await new Promise((resolve) => original.close(resolve));
  const replay = await app(["replay", dir], {
    binary: join(dir, ".blood", "app"),
  });
  assert.equal(replay.status, "PASS");
  assert.equal(replay.original_rechecked, false);
});
test("reject malformed, trailing or colliding port announcements", async (t) => {
  const { base } = project(t);
  const file = join(base, "announce");
  for (const text of ["80x", "8080", "123456", "42\\nbad"]) {
    writeFileSync(
      file,
      "#!/bin/sh\nprintf '" + text + "\\n'\nread ignored || exit 0\n",
      { mode: 0o700 },
    );
    await assert.rejects(
      serve(file, { kind: "http", port: 8080, cases: [{ path: "/" }] }, base),
      /port|stdout|server exited/,
    );
  }
});

test("report unexpected output during an outstanding HTTP request", async (t) => {
  const { base } = project(t);
  const file = join(base, "delayed");
  const script = `const net = require("node:net");
const server = net.createServer((socket) => {
  socket.on("data", () => process.stdout.write("bad\\n"));
});
server.listen(0, "127.0.0.1", () => console.log(server.address().port));
setTimeout(() => process.exit(1), 5000);
`;
  writeFileSync(file, `#!/usr/bin/env node\n${script}`, { mode: 0o700 });
  await assert.rejects(
    serve(file, { kind: "http", port: 1, cases: [{ path: "/" }] }, base),
    /unexpected server stdout/,
  );
});
