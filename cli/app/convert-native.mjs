import { lstatSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { signature } from "../contract.mjs";
import { compile } from "../native.mjs";
import { literal, numberValue, reject, stringValue } from "../scalars.mjs";
import { field, kids, line, parseFile, parseText, select } from "../syntax.mjs";
import {
  digest,
  ensure,
  newDirectory,
  readJson,
  run,
  save,
  scratchAsync,
  write,
} from "../system.mjs";
import { translate } from "../translate.mjs";
import { differences, observeCli, validate } from "./cases.mjs";

const toolchains = {
  go: ["go", "build", "-o", "original", "main.go"],
  rust: ["rustc", "--edition=2021", "-o", "original", "main.rs"],
  c: ["cc", "-std=c11", "-o", "original", "main.c"],
};

function entryPoint({ language, root }) {
  let main;
  for (const node of kids(root)) {
    if (language === "go") {
      if (node.type === "package_clause" && kids(node)[0].text === "main")
        continue;
      if (node.type === "import_declaration") {
        for (const spec of node.descendantsOfType("import_spec")) {
          if (!/^"(fmt|os|strconv)"$/.test(spec.text))
            reject(spec, "unsupported Go import");
        }
        continue;
      }
      if (
        node.type !== "function_declaration" ||
        field(node, "name").text === "init"
      )
        reject(node, "unsupported Go declaration");
    } else if (language === "rust") {
      if (node.type === "use_declaration") {
        if (
          !/^std::(env(::args)?|process(::exit)?|\{(env,\s*process|process,\s*env)\})$/.test(
            field(node, "argument").text,
          )
        )
          reject(node, "unsupported Rust import");
        continue;
      }
      if (node.type !== "function_item")
        reject(node, "unsupported Rust declaration");
    } else {
      if (node.type === "preproc_include") {
        if (
          !/^<(stdio|stdlib|string|stdint|stdbool)\.h>$/.test(
            field(node, "path").text,
          )
        )
          reject(node, "unsupported C include");
        continue;
      }
      if (node.type !== "function_definition")
        reject(node, "unsupported C declaration");
    }
    const decl = language === "c" ? field(node, "declarator") : node;
    const name = field(decl, language === "c" ? "declarator" : "name");
    if (name?.text !== "main") continue;
    const params = field(decl, "parameters").text.replace(/\s/g, "");
    if (
      main ||
      !(language === "c"
        ? /^\((?:void|intargc,char(?:\*\*argv|\*argv\[\]))?\)$/.test(params)
        : params === "()")
    )
      reject(node, "expected one conventional main entry point");
    main = field(node, "body");
  }
  if (!main) reject(root, "missing main function");
  return main;
}

const value = (text, type = "i64") => ({ text, type });
const compact = (node) => node.text.replace(/\s/g, "");
const argumentsOf = (node) => kids(field(node, "arguments"));
const statements = (block) =>
  kids(block).flatMap((n) => (n.type === "statement_list" ? kids(n) : [n]));

class Cli {
  constructor(parsed) {
    this.parsed = parsed;
    this.language = parsed.language;
    this.locals = new Map();
    this.helpers = new Map();
    this.argCount = 0;
    this.guard = null;
    this.parseNumbers = false;
  }

  helper(node, name, types) {
    if (this.helpers.has(name)) {
      const h = this.helpers.get(name);
      if (!h.code) reject(node, "recursive helper");
      if (h.types.join() !== types.join())
        reject(node, "helper argument types differ");
      return h;
    }
    try {
      const fn = select(this.parsed, name, true);
      if (!fn || name === "main") reject(node, "unsupported call to " + name);
      const shape = signature(fn);
      if (
        !shape ||
        !["i64", "str"].includes(shape.result) ||
        shape.types.join() !== types.join()
      )
        reject(node, "expected matching string or integer helper signature");
      const h = {
        call: "local_" + this.helpers.size,
        type: shape.result,
        types,
      };
      this.helpers.set(name, h);
      h.code = translate(this.parsed, fn, shape, {
        symbolName: h.call,
        resolveExternal: (target, inputs) =>
          select(this.parsed, target, true)
            ? this.helper(fn.node, target, inputs)
            : null,
      });
      return h;
    } catch (error) {
      if (/at line \d+/.test(error.message)) throw error;
      reject(node, error.message);
    }
  }

  argument(node, index) {
    if (!Number.isInteger(index) || index < 1 || index > 1024)
      reject(node, "expected a positive argument index from 1 to 1024");
    this.argCount = Math.max(this.argCount, index);
    return value(`args[${index - 1}].clone()`, "str");
  }

  integer(node) {
    const arg = this.expr(node);
    if (arg.type !== "str") reject(node, "expected decimal text");
    this.parseNumbers = true;
    return value(`std.num.parse_i64(${arg.text})?`);
  }

  expr(node) {
    const lang = this.language;
    if (node.type === "identifier" && this.locals.has(node.text))
      return this.locals.get(node.text);
    if (["string_literal", "interpreted_string_literal"].includes(node.type))
      return value(literal(stringValue(node, lang)), "str");
    if (/^-?(0|[1-9]\d*)$/.test(node.text))
      return value(String(numberValue(node)));
    if (
      node.type === "parenthesized_expression" ||
      (lang === "rust" && node.type === "reference_expression")
    )
      return this.expr(kids(node)[0]);
    if (["index_expression", "subscript_expression"].includes(node.type)) {
      const match = /^([\w.]+)\[(0|[1-9]\d*)\]$/.exec(compact(node));
      if (
        match &&
        match[1] ===
          (lang === "go" ? "os.Args" : lang === "c" ? "argv" : this.rustArgs)
      )
        return this.argument(node, Number(match[2]));
    }
    if (node.type !== "call_expression")
      reject(node, "unsupported CLI expression");
    const target = field(node, "function");
    const args = argumentsOf(node);
    if (lang === "rust") {
      const nth =
        /^(?:(?:std::)?env::)?args\(\)\.nth\((\d+)\)\.unwrap\(\)$/.exec(
          compact(node),
        );
      if (nth) return this.argument(node, Number(nth[1]));
      const receiver = field(target, "value");
      if (receiver && !args.length) {
        if (["as_str", "clone"].includes(field(target, "field").text))
          return this.expr(receiver);
        if (
          field(target, "field").text === "unwrap" &&
          receiver.type === "call_expression" &&
          !argumentsOf(receiver).length
        ) {
          const parse = field(receiver, "function");
          const method = field(parse, "function") ?? parse;
          if (
            field(method, "field")?.text === "parse" &&
            (!field(parse, "type_arguments") ||
              /^<i(?:32|64)>$/.test(compact(field(parse, "type_arguments"))))
          )
            return this.integer(field(method, "value"));
        }
      }
    }
    if (lang === "c" && target.text === "atoi" && args.length === 1)
      return this.integer(args[0]);
    if (target.type !== "identifier") reject(node, "unsupported CLI call");
    const inputs = args.map((arg) => this.expr(arg));
    const helper = this.helper(
      node,
      target.text,
      inputs.map((a) => a.type),
    );
    return value(
      `${helper.call}(${inputs.map((a) => a.text).join(", ")})`,
      helper.type,
    );
  }

  bind(row) {
    let name, init, parsed;
    if (row.type === "short_var_declaration") {
      const names = kids(field(row, "left")),
        values = kids(field(row, "right"));
      name = names[0];
      init = values[0];
      parsed =
        names.length === 2 &&
        names[1].text === "_" &&
        field(init, "function")?.text === "strconv.Atoi" &&
        argumentsOf(init).length === 1;
      if (values.length !== 1 || (!parsed && names.length !== 1))
        reject(row, "unsupported Go assignment");
    } else if (row.type === "let_declaration") {
      name = field(row, "pattern");
      init = field(row, "value");
      if (
        name.type === "identifier" &&
        init &&
        /^(?:(?:std::)?env::)?args\(\)\.collect(?:::<Vec<(?:String|_)>>)?\(\)$/.test(
          compact(init),
        )
      ) {
        if (this.rustArgs || this.locals.has(name.text))
          reject(row, "duplicate argument vector");
        this.rustArgs = name.text;
        return [];
      }
    } else {
      const decl = field(row, "declarator");
      if (row.childrenForFieldName("declarator").length !== 1)
        reject(row, "expected one C variable");
      name = field(decl, "declarator");
      if (name?.type === "pointer_declarator") name = field(name, "declarator");
      init = field(decl, "value");
    }
    if (
      name?.type !== "identifier" ||
      !init ||
      this.locals.has(name.text) ||
      name.text === this.rustArgs
    )
      reject(row, "expected one initialized local");
    const rhs = parsed ? this.integer(argumentsOf(init)[0]) : this.expr(init);
    const local = "v" + this.locals.size;
    this.locals.set(name.text, value(local, rhs.type));
    return [`let ${local}: ${rhs.type} = ${rhs.text}`];
  }

  print(node, kind, args) {
    const pieces = [];
    const text = (s) => {
      if (s) pieces.push(literal(s));
    };
    const add = (arg) =>
      pieces.push(arg.type === "str" ? arg.text : '"${' + arg.text + '}"');
    if (kind === "eprintln") {
      if (args.length !== 1 || args[0].type !== "string_literal")
        reject(node, "expected a literal diagnostic");
      const message = stringValue(args[0], "rust");
      if (/[{}]/.test(message)) reject(node, "unsupported diagnostic format");
      return [`std.sys.Stdio.eprintln(${literal(message)})`];
    }
    if (kind === "fmt.Println" || kind === "puts") {
      if (kind === "puts" && args.length !== 1)
        reject(node, "expected puts(string)");
      args.forEach((arg, i) => {
        if (i) text(" ");
        const item = this.expr(arg);
        if (kind === "puts" && item.type !== "str")
          reject(arg, "expected puts(string)");
        add(item);
      });
      text("\n");
    } else {
      const rust = kind === "println";
      if (!args.length && !rust) reject(node, "missing format string");
      if (args.length && args[0].type !== "string_literal")
        reject(args[0], "expected a literal output format");
      const fmt = args.length ? stringValue(args[0], this.language) : "";
      let offset = 0,
        i = 1;
      for (const m of fmt.matchAll(
        rust ? /\{\}|\{\{|\}\}|[{}]/g : /%%|%s|%d|%i|%ld|%lld|%/g,
      )) {
        text(fmt.slice(offset, m.index));
        offset = m.index + m[0].length;
        if (m[0].length === 1) reject(node, "unsupported output format");
        if (["%%", "{{", "}}"].includes(m[0])) text(m[0][0]);
        else {
          if (!args[i]) reject(node, "missing output value");
          const arg = this.expr(args[i++]);
          if (!rust && arg.type !== (m[0] === "%s" ? "str" : "i64"))
            reject(node, "printf argument type mismatch");
          add(arg);
        }
      }
      if (i !== args.length && args.length)
        reject(node, "unexpected output values");
      text(fmt.slice(offset));
      if (rust) text("\n");
    }
    return pieces.map((p) => `std.sys.Stdio.write_out(${p})?`);
  }

  // Only an early, terminating argument-count check can protect later reads.
  async argumentGuard(node) {
    const condition = field(node, "condition");
    const source = field(condition, "value") ?? condition;
    const count =
      this.language === "c"
        ? "argc"
        : this.language === "go"
          ? "len(os.Args)"
          : this.rustArgs + ".len()";
    const match = /^(.+?)(<|!=|<=)([1-9]\d*)$/.exec(compact(source));
    if (
      this.guard ||
      this.argCount ||
      field(node, "alternative") ||
      field(node, "initializer") ||
      !match ||
      match[1] !== count ||
      Number(match[3]) > 1025 ||
      (this.language === "rust" && !this.rustArgs)
    )
      reject(node, "expected a leading argument count guard");
    const then = field(node, "consequence");
    const rows = ["block", "compound_statement"].includes(then.type)
      ? statements(then)
      : [then];
    const body = [];
    for (const row of rows) {
      if (
        body.at(-1)?.startsWith("return ") ||
        ![
          "expression_statement",
          "return_statement",
          "return_expression",
          "call_expression",
        ].includes(row.type)
      )
        reject(row, "unsupported argument count guard");
      body.push(...(await this.statement(row, true)));
    }
    if (this.argCount || !body.at(-1)?.startsWith("return "))
      reject(then, "argument count guard must exit before reading arguments");
    const minimum = Number(match[3]) - (match[2] === "<=" ? 0 : 1);
    const op = match[2] === "!=" ? "!=" : "<";
    this.guard = { minimum, op };
    return [
      `if args.len() ${op} ${minimum} {`,
      ...body.map((l) => "    " + l),
      "}",
    ];
  }

  async statement(row, inGuard = false) {
    if (
      ["declaration", "let_declaration", "short_var_declaration"].includes(
        row.type,
      )
    )
      return this.bind(row);
    const call = row.type === "expression_statement" ? kids(row)[0] : row;
    if (!inGuard && ["if_expression", "if_statement"].includes(call.type))
      return this.argumentGuard(call);
    if (
      this.language === "rust" &&
      call.type === "macro_invocation" &&
      ["println", "eprintln"].includes(field(call, "macro").text)
    ) {
      // A Rust macro contains tokens. Parse its arguments as ordinary expressions.
      const tokens = kids(call).at(-1);
      if (!tokens.text.startsWith("(")) reject(call, "expected println!(...)");
      return parseText(
        "rust",
        "\n".repeat(line(call) - 1) +
          "fn print_args(){ output" +
          tokens.text +
          "; }",
        ({ root }) =>
          this.print(
            call,
            field(call, "macro").text,
            argumentsOf(root.descendantsOfType("call_expression")[0]),
          ),
      );
    }
    if (call.type === "return_statement" || call.type === "return_expression")
      return this.exit(call, kids(call));
    if (call.type !== "call_expression")
      reject(row, "unsupported main statement");
    const target = field(call, "function").text;
    const args = argumentsOf(call);
    if (
      (this.language === "go" && target === "fmt.Println") ||
      (this.language === "c" && ["puts", "printf"].includes(target))
    )
      return this.print(row, target, args);
    if (
      (this.language === "go" && target === "os.Exit") ||
      (this.language === "rust" &&
        /^(?:(?:std::)?process::)?exit$/.test(target)) ||
      (this.language === "c" && target === "exit")
    )
      return this.exit(row, args);
    reject(row, "unsupported main call");
  }

  exit(node, args) {
    if (!args.length && node.type.startsWith("return")) return ["return 0"];
    if (args.length !== 1) reject(node, "expected one exit status");
    const code = this.expr(args[0]);
    if (code.type !== "i64" || Number(code.text) < 0 || Number(code.text) > 255)
      reject(node, "expected a u8 exit status");
    return [`let status: i64 = ${code.text}`, "return status.to_u8()"];
  }

  async emit(name) {
    const block = entryPoint(this.parsed);
    const rows = statements(block);
    const lines = [];
    for (const row of rows) {
      if (lines.at(-1)?.startsWith("return "))
        reject(row, "unexpected statement after exit");
      lines.push(...(await this.statement(row)));
    }
    if (!lines.at(-1)?.startsWith("return ")) lines.push("return 0");
    const needs = [],
      fails = [];
    if (lines.some((l) => l.trimStart().startsWith("std.sys.Stdio."))) {
      needs.push("std.sys.Stdio");
    }
    if (
      lines.some((l) => l.trimStart().startsWith("std.sys.Stdio.write_out"))
    ) {
      fails.push("std.sys.IoError");
    }
    if (this.argCount || this.guard) {
      needs.push("std.sys.Env");
      lines.unshift("let args = std.os.args()");
    }
    if (this.parseNumbers) fails.push("std.Malformed", "std.Overflow");
    const effects =
      (needs.length ? ` needs { ${needs.join(", ")} }` : "") +
      (fails.length ? ` fails { ${fails.join(", ")} }` : "");
    return [
      `namespace ${name}`,
      "",
      ...Array.from(this.helpers.values(), (h) => h.code),
      `pub fn main() -> u8${effects} {`,
      ...lines.map((l) => "    " + l),
      "}",
      "",
    ].join("\n");
  }
}

function cliCases(cases, argCount, guard) {
  const supplied = typeof cases === "string" ? readJson(cases) : cases;
  if (supplied && !Array.isArray(supplied)) {
    validate(supplied);
    ensure(supplied.kind === "cli", "--cases expects a CLI manifest");
    return supplied.cases;
  }
  if (supplied !== undefined) return supplied;
  const length = Math.max(argCount, guard?.minimum ?? 0);
  if (!length) return [{}];
  const probes = [7, 19].map((seed) => ({
    args: Array.from({ length }, (_, i) => String(seed + i)),
  }));
  if (guard?.minimum) probes.push({ args: [] });
  return probes;
}

export async function convertNativeCli(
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
  const { code, bytes, language, argCount, guard } = await parseFile(
    entry,
    async (parsed) => {
      ensure(toolchains[parsed.language], "expected Go, Rust or C source");
      const cli = new Cli(parsed);
      const code = await cli.emit(name);
      return {
        code,
        bytes: parsed.bytes,
        language: parsed.language,
        argCount: cli.argCount,
        guard: cli.guard,
      };
    },
  );
  const files = {
    "package.blood": `Package {\n    name: "${name}"\n    version: "0.1.0"\n    entry: "${name}.main"\n}\n`,
    "main.blood": code,
  };
  return scratchAsync(async (dir) => {
    // Compile the exact bytes inspected above. Never run a manifest's command.
    const [tool, ...flags] = toolchains[language];
    const spec = {
      kind: "cli",
      command: [join(dir, "original")],
      cases: cliCases(cases, argCount, guard),
    };
    validate(spec);
    for (const { args = [] } of spec.cases) {
      const guarded =
        guard &&
        (guard.op === "!="
          ? args.length !== guard.minimum
          : args.length < guard.minimum);
      ensure(
        guarded || args.length >= argCount,
        "case does not supply enough arguments for main",
      );
    }
    write(join(dir, flags.at(-1)), bytes);
    run(tool, flags, { cwd: dir, timeout: 120000 });
    const expected = observeCli(spec, dir);
    for (const [file, data] of Object.entries(files))
      write(join(dir, file), data);
    const built = compile(dir);
    const verification = differences(
      expected,
      observeCli(spec, dir, [built.path]),
    );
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
