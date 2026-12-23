import { request, validateHeaderName, validateHeaderValue } from "node:http";
import { ensure } from "../system.mjs";

const defaults = ["content-type", "location"];
export const methods = Object.freeze([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);
export const responseNames = (spec) =>
  (spec.compare_headers ?? defaults).map((n) => n.toLowerCase());
export function portNumber(value) {
  ensure(
    Number.isInteger(value) && value > 0 && value <= 65535,
    "expected a loopback port between 1 and 65535",
  );
  return value;
}

export function validateHttp(spec) {
  portNumber(spec.port);
  ensure(
    Object.keys(spec).every((k) =>
      ["port", "kind", "cases", "compare_headers"].includes(k),
    ),
    "unknown HTTP fixture field",
  );
  const names =
    spec.compare_headers === undefined ? defaults : spec.compare_headers;
  ensure(Array.isArray(names), "expected compare_headers array");
  const unique = new Set();
  for (const name of names) {
    validateHeaderName(name);
    ensure(!unique.has(name.toLowerCase()), "duplicate response header");
    unique.add(name.toLowerCase());
  }
  for (const row of spec.cases) {
    ensure(
      row &&
        typeof row === "object" &&
        !Array.isArray(row) &&
        Object.keys(row).every((k) =>
          ["path", "method", "headers", "body"].includes(k),
        ),
      "invalid HTTP case",
    );
    ensure(
      typeof row.path === "string" &&
        /^\/(?!\/)[!-~]*$/.test(row.path) &&
        !/[#\\]/.test(row.path),
      "expected a local URL path with encoded text",
    );
    ensure(
      row.method === undefined || methods.includes(row.method),
      "unsupported HTTP method",
    );
    ensure(
      row.body === undefined ||
        (typeof row.body === "string" && row.body.isWellFormed()),
      "expected text request body",
    );
    if (row.headers !== undefined) {
      ensure(
        row.headers &&
          typeof row.headers === "object" &&
          !Array.isArray(row.headers),
        "expected named request headers",
      );
      const seen = new Set([
        "content-length",
        "host",
        "transfer-encoding",
        "connection",
        "upgrade",
        "expect",
      ]);
      for (const [name, value] of Object.entries(row.headers)) {
        validateHeaderName(name);
        ensure(
          !seen.has(name.toLowerCase()) && typeof value === "string",
          "reserved or duplicate header, or invalid value",
        );
        validateHeaderValue(name, value);
        seen.add(name.toLowerCase());
      }
    }
  }
}

function exchange(row, port, names, signal) {
  return new Promise((resolve, reject) => {
    const body = row.body === undefined ? null : Buffer.from(row.body);
    const headers = { ...row.headers };
    if (body) headers["Content-Length"] = body.length;
    const req = request(
      {
        hostname: "127.0.0.1",
        port,
        path: row.path,
        method: row.method ?? "GET",
        agent: false,
        headers,
        signal,
      },
      (res) => {
        const chunks = [];
        let bytes = 0;
        res.on("error", reject);
        res.on("data", (chunk) => {
          bytes += chunk.length;
          if (bytes > 16 * 1024 * 1024)
            res.destroy(new Error("HTTP response exceeds 16 MiB"));
          else chunks.push(chunk);
        });
        res.on("end", () => {
          if (!res.complete)
            return reject(new Error("incomplete HTTP response"));
          resolve({
            status: res.statusCode,
            headers: Object.fromEntries(
              names.map((name) => [name, res.headersDistinct[name] ?? []]),
            ),
            body: Buffer.concat(chunks).toString("base64"),
          });
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

export async function observeHttp(spec, port = spec.port, signal) {
  validateHttp(spec);
  portNumber(port);
  const names = responseNames(spec);
  const answers = [];
  for (const row of spec.cases) {
    const deadline = AbortSignal.timeout(15000);
    answers.push(
      await exchange(
        row,
        port,
        names,
        signal ? AbortSignal.any([deadline, signal]) : deadline,
      ),
    );
  }
  return answers;
}
