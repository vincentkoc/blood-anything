import { lstatSync, mkdirSync } from "node:fs";
import {
  STATUS_CODES,
  validateHeaderName,
  validateHeaderValue,
} from "node:http";
import { join } from "node:path";
import { compile } from "../native.mjs";
import { literal, numberValue, reject, stringValue } from "../scalars.mjs";
import { field, js, kids, parseFile } from "../syntax.mjs";
import {
  digest,
  ensure,
  newDirectory,
  readJson,
  save,
  scratchAsync,
  write,
} from "../system.mjs";
import { differences, validate } from "./cases.mjs";
import { methods, responseNames } from "./http.mjs";
import { serve } from "./server.mjs";

function string(node) {
  if (node.type !== "string") reject(node, "expected a literal string");
  return stringValue(node);
}

function jsHandler(root) {
  let factory, server, handler;
  for (const row of kids(root)) {
    if (row.type === "import_statement") {
      const clause = kids(row)[0].text;
      if (
        factory ||
        !["http", "node:http"].includes(string(field(row, "source")))
      )
        reject(row, "unsupported HTTP import");
      if (/^(?:\*\s+as\s+)?http$/.test(clause)) factory = "http.createServer";
      else if (/^\{\s*createServer\s*,?\s*\}$/.test(clause))
        factory = "createServer";
      else reject(row, "unsupported HTTP import");
      continue;
    }
    const decl = ["lexical_declaration", "variable_declaration"].includes(
      row.type,
    );
    if (
      (!decl && row.type !== "expression_statement") ||
      kids(row).length !== 1
    )
      reject(row, "unsupported HTTP setup");
    const item = kids(row)[0];
    let call = decl ? field(item, "value") : item;
    const id = field(item, "name");
    if (call?.type !== "call_expression" || (decl && id?.type !== "identifier"))
      reject(row, "expected a static HTTP server");
    const fn = field(call, "function");
    const args = kids(field(call, "arguments"));
    if (decl && fn.text === "require") {
      if (
        factory ||
        id.text !== "http" ||
        args.length !== 1 ||
        !["http", "node:http"].includes(string(args[0]))
      )
        reject(row, "unsupported HTTP import");
      factory = "http.createServer";
      continue;
    }
    if (field(fn, "property")?.text === "listen") {
      if (
        !/^\d+$/.test(args[0]?.text) ||
        args.length > 2 ||
        (args[1] && !["localhost", "127.0.0.1"].includes(string(args[1])))
      )
        reject(row, "expected a static listen port and optional loopback host");
      call = field(fn, "object");
      if (!decl && server && call.text === server) {
        server = null;
        continue;
      }
    }
    if (handler || !factory || field(call, "function")?.text !== factory)
      reject(row, "expected one http.createServer call");
    const handlers = kids(field(call, "arguments"));
    handler = handlers[0];
    if (
      handlers.length !== 1 ||
      !["arrow_function", "function_expression"].includes(handler.type) ||
      handler.children.some((child) => child.type === "async") ||
      field(handler, "body")?.type !== "statement_block"
    )
      reject(call, "expected a single inline HTTP handler");
    const params = kids(field(handler, "parameters")).map((p) => {
      if (p.type === "identifier") return p.text;
      if (p.type === "required_parameter" && !field(p, "value"))
        return field(p, "pattern")?.text;
    });
    if (params.join(",") !== "req,res") reject(handler, "expected (req, res)");
    server = id?.text;
  }
  if (!handler) reject(root, "missing http.createServer handler");
  return field(handler, "body");
}

function pythonHandler(root) {
  const imports = new Set();
  let handler,
    className,
    launched = false;
  for (const row of kids(root)) {
    if (row.type === "import_from_statement") {
      const names = row.childrenForFieldName("name").map((n) => n.text);
      if (
        field(row, "module_name")?.text !== "http.server" ||
        !names.length ||
        names.some((n) => !["BaseHTTPRequestHandler", "HTTPServer"].includes(n))
      )
        reject(row, "unsupported Python HTTP import");
      for (const name of names) imports.add(name);
    } else if (
      row.type === "class_definition" &&
      !handler &&
      imports.has("BaseHTTPRequestHandler") &&
      /^\(\s*BaseHTTPRequestHandler\s*\)$/.test(
        field(row, "superclasses")?.text,
      )
    ) {
      className = field(row, "name").text;
      const members = kids(field(row, "body"));
      for (const fn of members) {
        if (
          handler ||
          fn.type !== "function_definition" ||
          field(fn, "name").text !== "do_GET" ||
          !/^\(\s*self\s*\)$/.test(field(fn, "parameters").text) ||
          fn.children[0].type === "async"
        )
          reject(fn, "expected a single do_GET(self) handler");
        handler = field(fn, "body");
      }
    } else {
      let setup = row;
      if (
        row.type === "if_statement" &&
        /^__name__\s*==\s*(["'])__main__\1$/.test(
          field(row, "condition").text,
        ) &&
        !field(row, "alternative")
      ) {
        const rows = kids(field(row, "consequence"));
        if (rows.length !== 1) reject(row, "expected one server launch");
        setup = rows[0];
      }
      const launch =
        /^HTTPServer\(\s*\(\s*(["'])(?:127\.0\.0\.1|localhost|)\1\s*,\s*\d+\s*\)\s*,\s*([A-Za-z_]\w*)\s*\)\.serve_forever\(\)$/.exec(
          setup.text,
        );
      if (
        !handler ||
        launched ||
        !imports.has("HTTPServer") ||
        launch?.[2] !== className
      )
        reject(setup, "unsupported Python HTTP setup or import");
      launched = true;
    }
  }
  if (!handler) reject(root, "missing BaseHTTPRequestHandler.do_GET");
  return handler;
}

function condition(node, python, match) {
  if (node.type === "parenthesized_expression")
    return condition(kids(node)[0], python, match);
  const [left, right] = kids(node);
  const op = node.children.find((c) => !c.isNamed)?.text;
  if (!python && node.type === "binary_expression" && op === "&&") {
    condition(left, python, match);
    condition(right, python, match);
    return;
  }
  const key =
    left?.text === (python ? "self.path" : "req.url")
      ? "path"
      : !python && left?.text === "req.method"
        ? "method"
        : null;
  if (
    !key ||
    match[key] ||
    kids(node).length !== 2 ||
    op !== (python ? "==" : "===")
  )
    reject(node, "expected a static HTTP path or method comparison");
  const value = string(right);
  if (
    key === "method"
      ? !methods.includes(value)
      : !/^\/(?!\/)[!-~]*$/.test(value) || /[#\\]/.test(value)
  )
    reject(right, "unsupported HTTP " + key);
  match[key] = value;
}

function pythonBody(node) {
  if (node.type === "string" && /^b["']/.test(node.text)) {
    if (/[^\x00-\x7f]/.test(node.text)) reject(node, "expected ASCII bytes");
    return stringValue(
      {
        text: node.text.slice(1),
        descendantsOfType: () => [],
        startPosition: node.startPosition,
      },
      "python",
    );
  }
  const fn = field(node, "function");
  if (
    field(fn, "attribute")?.text === "encode" &&
    !kids(field(node, "arguments")).length
  )
    return string(field(fn, "object"));
  reject(node, "expected literal bytes or a literal .encode()");
}

function response(rows, python, needsReturn) {
  let status,
    body,
    ended = false,
    returned = false;
  const headers = new Map();
  function header(node, name, value) {
    const key = name.toLowerCase();
    try {
      validateHeaderName(name);
      validateHeaderValue(name, value);
    } catch {
      reject(node, "invalid response header");
    }
    if (
      headers.has(key) ||
      ["transfer-encoding", "connection", "trailer"].includes(key) ||
      /[^\x20-\x7e]/.test(value) ||
      value.trim() !== value
    )
      reject(node, "unsupported or duplicate response header");
    headers.set(key, value);
  }
  for (const row of rows) {
    if (returned) reject(row, "unexpected statement after return");
    returned = row.type === "return_statement";
    const call = kids(row)[0];
    if (returned && !call) continue;
    if (
      (!returned && row.type !== "expression_statement") ||
      call?.type !== (python ? "call" : "call_expression") ||
      body !== undefined
    )
      reject(row, "unsupported HTTP response statement");
    const fn = field(call, "function").text;
    const args = kids(field(call, "arguments"));
    if (
      !status &&
      fn === (python ? "self.send_response" : "res.writeHead") &&
      args.length >= 1 &&
      args.length <= (python ? 1 : 2)
    ) {
      status = numberValue(args[0]);
      if (status < 200 || status > 599) reject(row, "unsupported HTTP status");
      if (args[1]) {
        if (args[1].type !== "object")
          reject(args[1], "expected literal response headers");
        for (const pair of kids(args[1])) {
          if (pair.type !== "pair")
            reject(pair, "expected a literal header pair");
          const key = field(pair, "key");
          header(
            pair,
            key.type === "property_identifier" ? key.text : string(key),
            string(field(pair, "value")),
          );
        }
      }
    } else if (
      python &&
      status &&
      !ended &&
      fn === "self.send_header" &&
      args.length === 2
    )
      header(row, string(args[0]), string(args[1]));
    else if (
      python &&
      status &&
      !ended &&
      fn === "self.end_headers" &&
      !args.length
    )
      ended = true;
    else if (python && ended && fn === "self.wfile.write" && args.length === 1)
      body = pythonBody(args[0]);
    else if (!python && fn === "res.end" && args.length <= 1) {
      status ??= 200;
      body = args.length ? string(args[0]) : "";
    } else reject(row, "unsupported HTTP response call");
  }
  const last = rows.at(-1);
  if (needsReturn && !returned)
    reject(last, "expected return before the next response");
  if (python ? !ended : body === undefined)
    reject(last, "incomplete HTTP response");
  body ??= "";
  const size = String(Buffer.byteLength(body));
  if (
    ([204, 304].includes(status) && body) ||
    (headers.has("content-length") && headers.get("content-length") !== size)
  )
    reject(last, "body and status or Content-Length disagree");
  if (![204, 304].includes(status)) headers.set("content-length", size);
  headers.set("connection", "close");
  return { status, headers, body };
}

function parseRoutes({ language, root }) {
  const python = language === "python";
  ensure(
    python || js(language),
    "expected JavaScript, TypeScript or Python HTTP source",
  );
  const block = python ? pythonHandler(root) : jsHandler(root);
  const routes = [];
  function branch(node, more) {
    const match = python ? { method: "GET" } : {};
    condition(field(node, "condition"), python, match);
    const then = field(node, "consequence");
    const rows = ["block", "statement_block"].includes(then.type)
      ? kids(then)
      : [then];
    if (!rows.length) reject(then, "empty HTTP route");
    routes.push({ ...match, ...response(rows, python, more) });
  }
  let rows = kids(block);
  while (rows[0]?.type === "if_statement") {
    const [node, ...rest] = rows;
    branch(node, rest.length > 0);
    const alternatives = node.childrenForFieldName("alternative");
    if (alternatives.length && rest.length)
      reject(rest[0], "unsupported statements after if/else");
    rows = rest;
    for (const alt of alternatives) {
      if (alt.type === "elif_clause") branch(alt, false);
      else {
        const other = kids(alt)[0];
        rows = ["block", "statement_block"].includes(other.type)
          ? kids(other)
          : [other];
        if (!rows.length) reject(other, "empty HTTP fallback");
      }
    }
  }
  if (rows.length)
    routes.push({
      ...(python ? { method: "GET" } : {}),
      ...response(rows, python, false),
    });
  if (!routes.length) reject(block, "expected an HTTP response");
  if (routes.at(-1).method || routes.at(-1).path)
    routes.push({
      status: 404,
      headers: new Map([
        ["content-length", "9"],
        ["connection", "close"],
      ]),
      body: "Not Found",
    });
  return routes;
}

function main(name, routes) {
  const branches = routes.map(({ method, path, status, headers, body }) => {
    const test = [
      method && `parts[0] == ${literal(method)}`,
      path && `parts[1] == ${literal(path)}`,
    ]
      .filter(Boolean)
      .join(" && ");
    const wire = [
      `HTTP/1.1 ${status} ${STATUS_CODES[status] ?? "Response"}`,
      ...Array.from(headers, ([key, value]) => key + ": " + value),
      "",
      body,
    ].join("\r\n");
    if (routes.length === 1) return literal(wire);
    return test ? `if ${test} { ${literal(wire)} }` : `{ ${literal(wire)} }`;
  });
  const reply = branches.join("\n            else ");
  return `namespace ${name}

// One request per loopback connection. Announce the assigned port to the observer.
pub fn main() needs { std.sys.Net, std.sys.Stdio } fails { std.sys.IoError, std.Malformed } {
    let listener = std.sys.Net.listen(std.sys.SocketAddr.localhost(0), std.sys.ListenOptions {})?
    defer std.sys.Net.close(move listener)?
    let port = std.sys.Net.local_port(listener)?
    std.sys.Stdio.write_out("$port\\n")?
    while true {
        let client = std.sys.Net.accept(listener)?
        defer std.sys.Net.close(move client)?
        let request = std.bytes.Bytes.new()
        while request.len() < 8192 {
            if std.sys.Net.recv_upto(client, mut request, 1024)? == 0 { break }
            if request.to_str()?.contains("\\r\\n\\r\\n") { break }
        }
        let parts = request.to_str()?.split(" ")
        if parts.len() < 3 { continue }
        let reply = ${reply}
        if parts[0] == "HEAD" {
            let head = reply.split("\\r\\n\\r\\n")[0].clone()
            std.sys.Net.send(client, "$head\\r\\n\\r\\n")?
        } else {
            std.sys.Net.send(client, reply)?
        }
    }
}
`;
}

function routeCases(routes) {
  const paths = new Set(routes.map((r) => r.path).filter(Boolean));
  let missing = "/missing";
  while (paths.has(missing)) missing += "_";
  paths.add(missing);
  const verbs = new Set([
    "GET",
    ...routes.map((r) => r.method).filter(Boolean),
  ]);
  const other = methods.find((m) => !verbs.has(m) && m !== "HEAD");
  if (other) verbs.add(other);
  return [...paths].flatMap((path) =>
    Array.from(verbs, (method) => ({ path, method })),
  );
}

async function verify(routes, path, dir, cases) {
  const provided = typeof cases === "string" ? readJson(cases) : cases;
  // serve reserves spec.port for the original. No original listener is needed here.
  const spec =
    Array.isArray(provided) || provided === undefined
      ? { kind: "http", port: 1, cases: provided ?? routeCases(routes) }
      : provided;
  validate(spec);
  ensure(spec.kind === "http", "--cases expects an HTTP manifest");
  const names = [
    ...new Set([
      ...responseNames(spec),
      ...routes.flatMap((r) => [...r.headers.keys()]),
    ]),
  ];
  const expected = spec.cases.map(({ method = "GET", path }) => {
    const route = routes.find(
      (r) => (!r.method || r.method === method) && (!r.path || r.path === path),
    );
    return {
      status: route.status,
      headers: Object.fromEntries(
        names.map((n) => [
          n,
          route.headers.has(n) ? [route.headers.get(n)] : [],
        ]),
      ),
      body: Buffer.from(method === "HEAD" ? "" : route.body).toString("base64"),
    };
  });
  return differences(
    expected,
    await serve(path, { ...spec, compare_headers: names }, dir),
  );
}

// Verify the parsed contract without starting or importing the source application.
export async function convertHttpApp(
  entry,
  outDir,
  { name = "app", cases } = {},
) {
  ensure(
    /^[a-z][a-z0-9_]*$/.test(name) &&
      !["std", "replay", "bin", "runner"].includes(name),
    "expected a lowercase package identifier",
  );
  ensure(
    !lstatSync(outDir, { throwIfNoEntry: false }),
    "destination already exists",
  );
  const routes = await parseFile(entry, parseRoutes);
  const files = {
    "package.blood": `Package {\n    name: "${name}"\n    version: "0.1.0"\n    entry: "${name}.main"\n}\n`,
    "main.blood": main(name, routes),
  };
  return scratchAsync(async (dir) => {
    for (const [file, data] of Object.entries(files))
      write(join(dir, file), data);
    const built = compile(dir);
    const verification = await verify(routes, built.path, dir, cases);
    if (verification.status !== "PASS")
      return { ...verification, mode: "app-convert" };
    const contract = {
      schema: 1,
      entry: name + ".main",
      compiler: built.compiler,
      binary_sha256: built.binary_sha256,
      platform: process.platform,
      arch: process.arch,
      files: Object.fromEntries(
        Object.entries(files).map(([file, data]) => [file, digest(data)]),
      ),
      verification,
    };
    newDirectory(outDir);
    for (const [file, data] of Object.entries(files))
      write(join(outDir, file), data);
    mkdirSync(join(outDir, "bin"), { mode: 0o700 });
    const binary = join(outDir, "bin", name);
    write(binary, built.binary, 0o700);
    save(join(outDir, "contract.json"), contract);
    return {
      ...verification,
      mode: "app-convert",
      directory: outDir,
      binary,
      ...contract,
    };
  });
}
