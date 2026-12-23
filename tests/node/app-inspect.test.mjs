import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { project } from "./fixture.mjs";
import { app } from "../../cli/app/main.mjs";
import { save } from "../../cli/system.mjs";
import { render } from "../../cli/main.mjs";

test("page through an archived CLI privately with the original and manifest gone", async (t) => {
  const { dir, base } = project(t);
  const file = join(base, "spec.json");
  save(file, {
    kind: "cli",
    command: [
      process.execPath,
      "-e",
      "process.stderr.write('secret');process.exitCode=Number(process.argv[1])",
    ],
    cases: [
      { args: ["4", "secret"], stdin: "猫" },
      { args: ["0"] },
      { args: ["4"] },
    ],
  });
  await app(["record", file, dir]);
  unlinkSync(file);
  const report = await app(["inspect", dir], { exit: "4", limit: "1" });
  assert.deepEqual(report.rows, [
    {
      case: 1,
      exit: 4,
      arguments: 2,
      stdin_bytes: 3,
      stdout_bytes: 0,
      stderr_bytes: 6,
    },
  ]);
  assert.equal(report.filtered, 2);
  assert.equal(report.next_offset, 1);
  assert.match(render(report), /--offset 1/);
  assert(!JSON.stringify(report).includes("secret"));
  assert.equal(
    (await app(["inspect", dir], { exit: "4", offset: "1" })).rows[0].case,
    3,
  );
  for (const flags of [
    { status: "500" },
    { exit: "256" },
    { limit: "0" },
    { offset: "-1" },
    { binary: "app" },
  ])
    await assert.rejects(app(["inspect", dir], flags));
  await assert.rejects(
    app(["gate", dir], { limit: "1", binary: "other" }),
    /inspect/,
  );
  writeFileSync(join(dir, "app.json"), "{}");
  await assert.rejects(app(["inspect", dir]), /recording changed/);
});

test("filter HTTP cases without any live service, path or response bytes", async (t) => {
  const { dir, base } = project(t);
  const server = createServer((req, res) => {
    res.writeHead(req.method === "POST" ? 422 : 200, { "X-Private": "secret" });
    res.end("é");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const file = join(base, "spec.json");
    save(file, {
      kind: "http",
      port: server.address().port,
      compare_headers: ["X-Private"],
      cases: [
        { path: "/secret" },
        { path: "/secret?v=1", method: "POST", body: "🙂" },
      ],
    });
    await app(["record", file, dir]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  const report = await app(["inspect", dir], { method: "post", status: "422" });
  assert.deepEqual(report.rows, [
    {
      case: 2,
      method: "POST",
      status: 422,
      request_bytes: 4,
      response_bytes: 2,
      header_count: 1,
    },
  ]);
  assert(!JSON.stringify(report).includes("secret"));
  assert.match(render(report), /POST 422/);
  await assert.rejects(app(["inspect", dir], { exit: "0" }), /kind/);
  await assert.rejects(app(["inspect", dir], { method: "any" }), /method/);
});
