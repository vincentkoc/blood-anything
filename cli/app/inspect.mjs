import { existsSync } from "node:fs";
import { join } from "node:path";
import { appSample } from "./record.mjs";
import { methods } from "./http.mjs";
import { integer } from "../probes.mjs";
import { ensure } from "../system.mjs";

export const inspectionFlags = {
  method: { type: "string", description: "Inspect only this HTTP method" },
  status: { type: "string", description: "Inspect only this HTTP status" },
  exit: { type: "string", description: "Inspect only this CLI exit code" },
  offset: {
    type: "string",
    description: "Skip this many filtered cases when inspecting",
  },
  limit: { type: "string", description: "Inspect 1–100 cases (default 20)" },
};

function summary(kind, input, answer, index) {
  if (kind === "http")
    return {
      case: index + 1,
      method: input.method ?? "GET",
      status: answer.status,
      request_bytes: Buffer.byteLength(input.body ?? ""),
      response_bytes: Buffer.byteLength(answer.body, "base64"),
      header_count: Object.values(answer.headers).reduce(
        (n, values) => n + values.length,
        0,
      ),
    };
  return {
    case: index + 1,
    exit: answer.exit,
    arguments: input.args?.length ?? 0,
    stdin_bytes: Buffer.byteLength(input.stdin ?? ""),
    stdout_bytes: Buffer.byteLength(answer.stdout, "base64"),
    stderr_bytes: Buffer.byteLength(answer.stderr, "base64"),
  };
}

export function inspectApp(dir, flags) {
  ensure(!existsSync(join(dir, ".writer")), "workspace has a writer");
  const { spec, expected } = appSample(dir);
  const http = spec.kind === "http";
  ensure(
    http
      ? flags.exit === undefined
      : flags.status === undefined && flags.method === undefined,
    "filter differs from application kind",
  );
  const offset = integer(flags.offset ?? 0, "--offset", 0, 1000);
  const limit = integer(flags.limit ?? 20, "--limit", 1, 100);
  const code = http ? flags.status : flags.exit;
  const filter =
    code === undefined
      ? null
      : http
        ? integer(code, "--status", 100, 999)
        : integer(code, "--exit", 0, 255);
  const method = flags.method?.toUpperCase();
  ensure(
    method === undefined || methods.includes(method),
    "unsupported HTTP method",
  );
  const matches = expected
    .map((answer, i) => summary(spec.kind, spec.cases[i], answer, i))
    .filter(
      (row) =>
        (filter === null || filter === (http ? row.status : row.exit)) &&
        (method === undefined || method === row.method),
    );
  return {
    schema: 1,
    mode: "app-inspect",
    status: "OK",
    kind: spec.kind,
    total: expected.length,
    filtered: matches.length,
    offset,
    next_offset: offset + limit < matches.length ? offset + limit : null,
    rows: matches.slice(offset, offset + limit),
  };
}

export function renderInspection(report) {
  return [
    report.filtered +
      "/" +
      report.total +
      " " +
      report.kind +
      " cases selected",
    ...report.rows.map(
      (row) =>
        "#" +
        row.case +
        "  " +
        (report.kind === "http"
          ? row.method +
            " " +
            row.status +
            "  " +
            row.request_bytes +
            " request bytes, " +
            row.response_bytes +
            " response bytes"
          : "exit " +
            row.exit +
            "  " +
            row.stdin_bytes +
            " in, " +
            row.stdout_bytes +
            " out, " +
            row.stderr_bytes +
            " err (bytes)"),
    ),
    ...(report.next_offset === null
      ? []
      : ["Continue with --offset " + report.next_offset]),
  ].join("\n");
}
