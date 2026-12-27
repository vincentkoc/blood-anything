import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { convertHttpApp } from "../../cli/app/convert-http.mjs";
import { convertNativeCli } from "../../cli/app/convert-native.mjs";
import { serve } from "../../cli/app/server.mjs";
import { save } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

test("HTTP conversion serves exact paths, methods, headers and UTF-8 after source removal", async (t) => {
  const { src, dir } = project(
    t,
    `import http from "node:http";
const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, {"Content-Type": "text/plain", "X-State": "ok"});
    return res.end("ready $猫");
  }
  if (req.method === "POST") {
    res.writeHead(201);
    return res.end("created");
  }
  res.writeHead(404, {"Content-Type": "text/plain"});
  res.end("missing");
});
server.listen(0,"127.0.0.1");`,
    "server.mjs",
  );
  const result = await convertHttpApp(src, dir, { name: "health" });
  assert.equal(result.status, "PASS", JSON.stringify(result));
  unlinkSync(src);
  const answers = await serve(
    result.binary,
    {
      kind: "http",
      port: 1,
      compare_headers: ["content-type", "x-state", "content-length"],
      cases: [
        { path: "/health" },
        { path: "/health?x=1" },
        { path: "/health", method: "POST" },
        { path: "/missing", method: "HEAD" },
      ],
    },
    dir,
  );
  assert.deepEqual(
    answers.map(({ status, headers, body }) => [
      status,
      headers["content-type"],
      headers["x-state"],
      headers["content-length"],
      Buffer.from(body, "base64").toString(),
    ]),
    [
      [200, ["text/plain"], ["ok"], ["10"], "ready $猫"],
      [404, ["text/plain"], [], ["7"], "missing"],
      [201, [], [], ["7"], "created"],
      [404, ["text/plain"], [], ["7"], ""],
    ],
  );
});

test("Python do_GET serves bytes and encoded strings", async (t) => {
  const { src, dir } = project(
    t,
    `from http.server import BaseHTTPRequestHandler, HTTPServer
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/health":
            self.send_response(200)
            self.send_header("X-Health", "yes")
            self.end_headers()
            self.wfile.write(b"ready")
        else:
            self.send_response(404)
            self.end_headers()
            self.wfile.write("missing".encode())
if __name__ == "__main__":
    HTTPServer(("localhost", 0), Handler).serve_forever()`,
    "server.py",
  );
  const result = await convertHttpApp(src, dir);
  assert.equal(result.status, "PASS", JSON.stringify(result));
  const answers = await serve(
    result.binary,
    {
      kind: "http",
      port: 1,
      compare_headers: ["X-Health"],
      cases: [{ path: "/health" }, { path: "/other" }],
    },
    dir,
  );
  assert.deepEqual(
    answers.map((r) => [
      r.status,
      r.headers["x-health"],
      Buffer.from(r.body, "base64").toString(),
    ]),
    [
      [200, ["yes"], "ready"],
      [404, [], "missing"],
    ],
  );
});

test("TypeScript accepts an inline typed handler and a literal path", async (t) => {
  const { src, dir } = project(
    t,
    `import * as http from "http";
http.createServer((req: http.IncomingMessage, res: http.ServerResponse) => {
  if (req.url === "/") { res.end("ok"); }
  else { res.writeHead(404); res.end("no"); }
}).listen(0);`,
    "server.ts",
  );
  const result = await convertHttpApp(src, dir);
  assert.equal(result.status, "PASS");
  assert.ok(result.matched >= 2);
});

const programs = [
  [
    "go",
    "main.go",
    `package main
import ("fmt"; "os"; "strconv")
func twice(n int) int { return n * 2 }
func main() {
    if len(os.Args) < 3 { fmt.Println("usage"); os.Exit(2) }
    n, _ := strconv.Atoi(os.Args[2])
    fmt.Println(os.Args[1], twice(n))
    os.Exit(7)
}`,
  ],
  [
    "rustc",
    "main.rs",
    `use std::env;
fn twice(n: i64) -> i64 { n * 2 }
fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() != 3 { eprintln!("usage"); std::process::exit(2); }
    let n = args[2].parse::<i64>().unwrap();
    println!("{} {}", args[1], twice(n));
    std::process::exit(7);
}`,
  ],
  [
    "cc",
    "main.c",
    String.raw`#include <stdio.h>
#include <stdlib.h>
int twice(int n) { return n * 2; }
int main(int argc, char **argv) {
    if (argc < 3) { puts("usage"); return 2; }
    int n = atoi(argv[2]);
    printf("%s %d\n", argv[1], twice(n));
    return 7;
}`,
  ],
];

for (const [compiler, file, source] of programs) {
  test(
    compiler +
      " CLI compares translated helpers, argv, both streams and exit against the original",
    async (t) => {
      if (
        spawnSync(compiler, [compiler === "go" ? "version" : "--version"]).error
          ?.code === "ENOENT"
      )
        return t.skip(compiler + " is not installed");
      const { base, src, dir } = project(t, source, file);
      const cases = join(base, "cases.json");
      save(cases, {
        kind: "cli",
        command: ["unused-command"],
        cases: [
          { args: ["first", "21"] },
          { args: ["猫", "-3"] },
          { args: [] },
        ],
      });
      const result = await convertNativeCli(src, dir, {
        name: "double",
        cases,
      });
      assert.equal(result.status, "PASS", JSON.stringify(result));
      assert.equal(result.matched, 3);
      assert.match(
        readFileSync(join(dir, "main.blood"), "utf8"),
        /pub fn main\(\) -> u8/,
      );
      assert.ok(existsSync(join(dir, "package.blood")));
      unlinkSync(src);
      const direct = spawnSync(result.binary, ["last", "8"], {
        encoding: "utf8",
      });
      assert.equal(direct.status, 7);
      assert.equal(direct.stdout, "last 16\n");
      assert.equal(direct.stderr, "");
      const usage = spawnSync(result.binary, [], { encoding: "utf8" });
      assert.equal(usage.status, 2);
      assert.equal(usage.stderr, compiler === "rustc" ? "usage\n" : "");
      assert.equal(usage.stdout, compiler === "rustc" ? "" : "usage\n");
    },
  );
}

test("native conversion probes a Rust nth argument without a manifest", async (t) => {
  if (spawnSync("rustc", ["--version"]).error?.code === "ENOENT")
    return t.skip("rustc is not installed");
  const { src, dir } = project(
    t,
    `fn twice(n: i64) -> i64 { n * 2 }
fn main() {
    let n = std::env::args().nth(1).unwrap().parse::<i64>().unwrap();
    println!("total: {}", twice(n));
}`,
    "main.rs",
  );
  const result = await convertNativeCli(src, dir);
  assert.equal(result.status, "PASS");
  assert.equal(result.matched, 2);
  const child = spawnSync(result.binary, ["23"], { encoding: "utf8" });
  assert.equal(child.status, 0);
  assert.equal(child.stdout, "total: 46\n");
});

test("a mismatch with the compiled original withholds the workspace", async (t) => {
  if (spawnSync("cc", ["--version"]).error?.code === "ENOENT")
    return t.skip("cc is not installed");
  // C atoi accepts a decimal prefix while Blood parses the whole string.
  const { src, dir } = project(
    t,
    `#include <stdlib.h>
int main(int argc, char *argv[]) { return atoi(argv[1]); }`,
    "main.c",
  );
  const result = await convertNativeCli(src, dir, {
    cases: [{ args: ["9"] }, { args: ["12x"] }],
  });
  assert.equal(result.status, "FAIL");
  assert.equal(result.matched, 1);
  assert.equal(result.first_mismatch.case, 2);
  assert.equal(existsSync(dir), false);
});

test("unsupported handlers and imports fail at their source lines before publication", async (t) => {
  for (const [file, source, expected] of [
    [
      "app.js",
      `const http = require("http");
http.createServer((req,res)=>{
  res.end(req.url);
});`,
      /line 3: expected a literal string/,
    ],
    [
      "app.ts",
      `import http from "node:http";
http.createServer((req,res)=>{
  if(req.url.startsWith("/a")) res.end("ok");
});`,
      /line 3: expected a static HTTP/,
    ],
    ["app.js", `import fs from "node:fs";`, /line 1: unsupported HTTP import/],
    [
      "app.py",
      `from http.server import BaseHTTPRequestHandler
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(self.path.encode())`,
      /line 6: expected a literal string/,
    ],
    [
      "main.go",
      `package main
import "net/http"
func main(){}`,
      /line 2: unsupported Go import/,
    ],
    [
      "main.rs",
      `use std::fs;
fn main(){}`,
      /line 1: unsupported Rust import/,
    ],
    [
      "main.c",
      `#include <time.h>
int main(void){return 0;}`,
      /line 1: unsupported C include/,
    ],
    ["main.c", `int main(void){return 256;}`, /line 1: expected a u8/],
  ]) {
    const { src, dir } = project(t, source, file);
    const convert = file.startsWith("app.") ? convertHttpApp : convertNativeCli;
    await assert.rejects(convert(src, dir), expected);
    assert.equal(existsSync(dir), false);
  }
});
