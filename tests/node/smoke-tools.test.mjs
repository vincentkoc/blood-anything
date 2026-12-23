import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readlinkSync, writeFileSync, existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";
import { scratch } from "../../cli/system.mjs";
import { isolateTools } from "../../scripts/isolate_tools.mjs";

test("an isolated compiler can execute its versioned linker from the first matching PATH entry", () =>
  scratch((root) => {
    const first = join(root, "first"),
      second = join(root, "second"),
      tools = join(root, "tools");
    for (const path of [first, second, tools]) mkdirSync(path);
    const executable = (directory, name, body) =>
      writeFileSync(join(directory, name), "#!/bin/sh\n" + body + "\n", {
        mode: 0o700,
      });
    executable(first, "ld.lld-18", "printf first-linker");
    executable(second, "ld.lld-18", "printf wrong-linker");
    executable(second, "ld.lld-19", "printf other-linker");
    executable(first, "python3", "exit 0");
    executable(first, "ld.lld-preview", "exit 0");
    writeFileSync(join(first, "clang"), "not executable", { mode: 0o600 });
    executable(second, "clang", "exec ld.lld-18");
    isolateTools(tools, [join(root, "missing"), first, second].join(delimiter));
    const result = spawnSync(join(tools, "clang"), [], {
      env: { PATH: tools },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "first-linker");
    assert.equal(
      readlinkSync(join(tools, "ld.lld-18")),
      join(first, "ld.lld-18"),
    );
    assert.equal(
      readlinkSync(join(tools, "ld.lld-19")),
      join(second, "ld.lld-19"),
    );
    assert.equal(existsSync(join(tools, "ld.lld-preview")), false);
    assert.equal(
      spawnSync("python3", [], { env: { PATH: tools } }).error?.code,
      "ENOENT",
    );
  }));
