// Compile and run a standalone C11 function driver with Clang.
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensure, run } from "../system.mjs";

function cParamType(raw, wire) {
  const clean = raw?.replace(/\s+/g, " ").trim();
  if (wire === "bool") return "bool";
  if (wire === "f64") return "double";
  if (wire === "str") return "const char *";
  if (["int", "int32_t", "int64_t", "long", "long long"].includes(clean))
    return clean;
  return "int64_t";
}

function printValueExpr(wire) {
  if (wire === "bool") return 'fputs(res ? "true" : "false", stdout);';
  if (wire === "f64") return 'printf("%.17g", res);';
  if (wire === "str") return "emit_json_str(res);";
  return 'printf("%" PRId64, (int64_t)res);';
}

function parseArgExpr(index, wire) {
  if (wire === "bool") return `bool a${index} = read_bool();`;
  if (wire === "f64") return `double a${index} = read_double();`;
  if (wire === "str") return `char *a${index} = read_str();`;
  return `int64_t a${index} = read_i64();`;
}

function freeArgExpr(index, wire) {
  return wire === "str" ? `free(a${index});` : "";
}

function buildDriverSource(name, shape, decls) {
  const protoParams = shape.types
    .map((wire, i) => cParamType(decls?.parameters?.[i], wire))
    .join(", ");
  const protoRet = cParamType(decls?.output, shape.result);
  const callArgs = shape.types.map((_, i) => `a${i}`).join(", ");
  const reads = shape.types
    .map((wire, i) => parseArgExpr(i, wire))
    .join("\n    ");
  const frees = shape.types
    .map((wire, i) => freeArgExpr(i, wire))
    .filter(Boolean)
    .join("\n    ");
  return `
#include <inttypes.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

extern ${protoRet} ${name}(${protoParams});

static char *read_line_alloc(void) {
  size_t cap = 128, len = 0;
  char *buf = (char *)malloc(cap);
  if (!buf) exit(2);
  int ch;
  while ((ch = fgetc(stdin)) != EOF && ch != '\\n') {
    if (len + 1 >= cap) {
      cap *= 2;
      buf = (char *)realloc(buf, cap);
      if (!buf) exit(2);
    }
    buf[len++] = (char)ch;
  }
  buf[len] = '\\0';
  return buf;
}

static int64_t read_i64(void) {
  char *line = read_line_alloc();
  char *end = NULL;
  int64_t v = strtoll(line, &end, 10);
  if (!end || *end != '\\0') exit(3);
  free(line);
  return v;
}

static double read_double(void) {
  char *line = read_line_alloc();
  char *end = NULL;
  double v = strtod(line, &end);
  if (!end || *end != '\\0') exit(3);
  free(line);
  return v;
}

static bool read_bool(void) {
  char *line = read_line_alloc();
  bool v = strcmp(line, "1") == 0;
  if (!v && strcmp(line, "0") != 0) exit(3);
  free(line);
  return v;
}

static char *read_str(void) {
  int64_t len = read_i64();
  if (len < 0 || len > 16 * 1024 * 1024) exit(3);
  char *buf = (char *)malloc((size_t)len + 1);
  if (!buf) exit(2);
  if (len > 0 && fread(buf, 1, (size_t)len, stdin) != (size_t)len) exit(3);
  if (fgetc(stdin) != '\\n') exit(3);
  buf[len] = '\\0';
  return buf;
}

static void emit_json_str(const char *s) {
  if (!s) exit(4);
  fputc('"', stdout);
  for (const unsigned char *p = (const unsigned char *)s; *p; p++) {
    if (*p == '"' || *p == '\\\\') {
      fputc('\\\\', stdout);
      fputc(*p, stdout);
    } else if (*p == '\\n') {
      fputs("\\\\n", stdout);
    } else if (*p == '\\r') {
      fputs("\\\\r", stdout);
    } else if (*p == '\\t') {
      fputs("\\\\t", stdout);
    } else if (*p < 0x20) {
      fprintf(stdout, "\\\\u%04x", *p);
    } else {
      fputc(*p, stdout);
    }
  }
  fputc('"', stdout);
}

int main(void) {
  char *token = read_line_alloc();
  int64_t count = read_i64();
  fputs(token, stdout);
  fputc('[', stdout);
  for (int64_t i = 0; i < count; i++) {
    if (i > 0) fputc(',', stdout);
    ${reads}
    ${protoRet} res = ${name}(${callArgs});
    ${printValueExpr(shape.result)}
    ${frees}
  }
  fputc(']', stdout);
  fputs(token, stdout);
  free(token);
  return 0;
}
`;
}

function encodeBatch(rows, types, token) {
  const parts = [Buffer.from(`${token}\n${rows.length}\n`, "utf8")];
  for (const row of rows) {
    for (let i = 0; i < types.length; i++) {
      const t = types[i];
      const v = row[i];
      if (t === "bool") parts.push(Buffer.from(v ? "1\n" : "0\n", "utf8"));
      else if (t === "str") {
        const bytes = Buffer.from(v, "utf8");
        parts.push(
          Buffer.from(`${bytes.length}\n`, "utf8"),
          bytes,
          Buffer.from("\n"),
        );
      } else {
        parts.push(Buffer.from(`${v}\n`, "utf8"));
      }
    }
  }
  return Buffer.concat(parts);
}

export function cDriver(source, name, shape, dir) {
  ensure(
    /^[a-zA-Z_]\w*$/.test(name) && name !== "main",
    "expected an ordinary C function name other than main",
  );
  ensure(
    shape?.types && shape?.result,
    "C observation requires an explicit or declared scalar signature",
  );
  ensure(
    !shape.types.some((t) => t.startsWith("Vec<")) &&
      !shape.result.startsWith("Vec<") &&
      !/^(Option|Result)</.test(shape.result),
    "C driver currently supports scalar i64, f64, bool, and str contracts",
  );
  const srcPath = join(dir, "source.c");
  const drvPath = join(dir, "driver.c");
  const exePath = join(dir, "observe");
  writeFileSync(srcPath, readFileSync(source));
  writeFileSync(drvPath, buildDriverSource(name, shape, shape.c));
  run(
    "clang",
    ["-std=c11", "-O1", "-fwrapv", "-o", exePath, srcPath, drvPath],
    {
      cwd: dir,
      timeout: 60000,
    },
  );
  return (rows) => {
    const token = randomBytes(16).toString("hex");
    const raw = run(exePath, [], {
      cwd: dir,
      input: encodeBatch(rows, shape.types, token),
      timeout: 15000,
      quiet: true,
    });
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(raw);
    ensure(
      text.startsWith(token + "[") && text.endsWith("]" + token),
      "missing or unexpected C observation output; the original must not write to stdout",
    );
    return JSON.parse(text.slice(token.length, -token.length));
  };
}
