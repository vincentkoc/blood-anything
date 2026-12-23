import { spawnSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { existsSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { root } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

test("MCP startup errors never write CLI diagnostics to the protocol stream", () => {
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [join(root, "bin/blood-anything.mjs"), "mcp", ...args],
      { encoding: "utf8", timeout: 5000 },
    );
  assert.doesNotMatch(run("--help").stdout, /--json/);
  for (const args of [
    [".", "--json"],
    ["--json"],
    ["file-that-does-not-exist"],
  ]) {
    const { status, stdout, stderr } = run(...args);
    assert.equal(status, 2);
    assert.equal(stdout, "");
    assert.ok(stderr.trim());
  }
});

for (const mode of ["legacy", "auto"]) {
  test(
    "MCP " + mode + " client gets bounded, live, read-only project tools",
    { timeout: 15000 },
    async (t) => {
      const { base } = project(t);
      const source = join(base, "project");
      mkdirSync(source);
      const marker = join(base, "launched");
      writeFileSync(
        join(source, "rule.mjs"),
        'import {writeFileSync} from "node:fs";writeFileSync(' +
          JSON.stringify(marker) +
          ',"oops");export function rate(x){return x*19}',
      );
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [join(root, "bin/blood-anything.mjs"), "mcp", source],
        cwd: base,
        stderr: "pipe",
      });
      const client = new Client(
        { name: "test-consumer", version: "1.0.0" },
        { versionNegotiation: { mode } },
      );
      await client.connect(transport);
      t.after(() => client.close());
      assert.equal(
        client.getNegotiatedProtocolVersion(),
        mode === "legacy" ? "2025-11-25" : "2026-07-28",
      );
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map((x) => x.name).sort(), [
        "blood_guide",
        "blood_inspect",
        "blood_summary",
      ]);
      assert.ok(
        tools.every(
          (x) =>
            x.annotations.readOnlyHint && x.annotations.openWorldHint === false,
        ),
      );
      const call = (name, args) => client.callTool({ name, arguments: args });
      for (const args of [
        { root: "elsewhere" },
        { workspaces: "elsewhere" },
        { limit: 51 },
        { offset: -1 },
        { view: "arbitrary" },
      ])
        assert.equal((await call("blood_summary", args)).isError, true);
      await assert.rejects(call("execute", {}), (e) => e.code === -32602);
      const workflow = await call("blood_guide", {});
      assert.match(workflow.structuredContent.markdown, /name: blood-anything/);
      assert.ok(
        (await call("blood_guide", { topic: "../../package" })).isError,
      );
      const fromSkill = await call("blood_guide", { topic: "semantics" });
      assert.equal(fromSkill.structuredContent.topic, "semantics");
      assert.deepEqual(
        JSON.parse(fromSkill.content[0].text),
        fromSkill.structuredContent,
      );
      assert.equal(
        (await call("blood_summary", { view: "restricted" })).structuredContent
          .total,
        0,
      );
      const result = await call("blood_summary", { limit: 1 });
      assert.equal(result.structuredContent.total, 1);
      assert.ok(!JSON.stringify(result).includes(base));
      const { id } = result.structuredContent.rows[0];
      assert.equal(
        (await call("blood_inspect", { id })).structuredContent.name,
        "rate",
      );
      assert.ok((await call("blood_inspect", { id: "f".repeat(24) })).isError);
      writeFileSync(join(source, "extra.py"), "def f(n:int)->int: return n");
      assert.equal(
        (await call("blood_summary", {})).structuredContent.total,
        2,
      );
      assert.equal(existsSync(marker), false);
      renameSync(source, join(base, "retired"));
      mkdirSync(source);
      const failed = await call("blood_summary", {});
      assert.equal(failed.isError, true);
      assert.ok(!JSON.stringify(failed).includes(base));
    },
  );
}
