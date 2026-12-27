// Entry-point emitters for JS/TS and Python CLI scripts converted to Blood.
import { field, kids } from "../syntax.mjs";
import {
  helpers,
  literal,
  numberValue,
  reject,
  stringValue,
} from "../scalars.mjs";
import { ensure } from "../system.mjs";

class EntryEmitter {
  constructor(parsed, { locals, builtins }, appName, compileUnit) {
    this.parsed = parsed;
    this.imports = locals;
    this.builtins = builtins;
    this.appName = appName;
    this.compileUnit = compileUnit;
    this.needs = new Set(["std.sys.Stdio"]);
    this.fails = new Set(["std.sys.IoError"]);
  }

  emitEnv(name, fallback, nonEmpty = false) {
    if (fallback.type !== "string")
      reject(fallback, "expected a string fallback");
    const value = literal(stringValue(fallback, this.parsed.language));
    // JS || also falls back on the empty string, unlike ?? and Python.
    const lookup = nonEmpty ? "var_non_empty" : "var";
    this.needs.add("std.sys.Env");
    return {
      text: `(std.sys.Env.${lookup}(${literal(name)}) ?? ${value})`,
      type: "str",
    };
  }

  isFsCall(fn, method, env) {
    const binding = fn.text === method ? method : "fs";
    return (
      (fn.text === method || fn.text === "fs." + method) &&
      this.builtins.has(binding) &&
      !env.has(binding)
    );
  }

  pathlibPath(fn, method, env) {
    const obj = field(fn, "object");
    if (
      field(fn, "attribute")?.text !== method ||
      obj?.type !== "call" ||
      field(obj, "function")?.text !== "Path" ||
      !this.builtins.has("Path") ||
      this.imports.has("Path") ||
      env.has("Path")
    )
      return null;
    const args = kids(field(obj, "arguments"));
    if (args.length !== 1) reject(obj, "expected Path with one argument");
    return args[0];
  }

  emitString(node, env, entryDeps, helperDeps) {
    const value =
      this.parsed.language === "python"
        ? this.emitPythonExpr(node, env, this.imports, entryDeps, helperDeps)
        : this.emitEntryExpr(node, env, this.imports, entryDeps, helperDeps);
    if (value.type !== "str") reject(node, "expected a string expression");
    return value.text;
  }

  emitParseInt(arg) {
    this.fails.add("std.Malformed");
    this.fails.add("std.Overflow");
    return { text: `std.num.parse_i64(${arg.text})?`, type: "i64" };
  }

  emitRead(path, env, entryDeps, helperDeps) {
    const text = this.emitString(path, env, entryDeps, helperDeps);
    this.needs.add("std.sys.Fs");
    this.fails.add("std.Malformed");
    return { text: `std.sys.Fs.read_text(${text})?`, type: "str" };
  }

  emitWrite(path, content, env, entryDeps, helperDeps) {
    const dest = this.emitString(path, env, entryDeps, helperDeps);
    const text = this.emitString(content, env, entryDeps, helperDeps);
    this.needs.add("std.sys.Fs");
    return `std.sys.write_text(${dest}, ${text})?`;
  }

  emitEntryExpr(
    node,
    env,
    imports,
    entryDeps,
    helperDeps,
    lang = "javascript",
  ) {
    switch (node.type) {
      case "parenthesized_expression":
        return this.emitEntryExpr(
          kids(node)[0],
          env,
          imports,
          entryDeps,
          helperDeps,
          lang,
        );
      case "identifier": {
        const bound = env.get(node.text);
        if (!bound) reject(node, "unknown name in entry: " + node.text);
        return bound.type === "str"
          ? { text: bound.text + ".clone()", type: "str" }
          : bound;
      }
      case "string":
        return { text: literal(stringValue(node, lang)), type: "str" };
      case "number":
      case "integer":
        return { text: String(numberValue(node)), type: "i64" };
      case "true":
      case "false":
        return { text: node.type.toLowerCase(), type: "bool" };
      case "member_expression": {
        const obj = field(node, "object");
        const prop = field(node, "property");
        if (prop?.text === "length") {
          const val = this.emitEntryExpr(
            obj,
            env,
            imports,
            entryDeps,
            helperDeps,
          );
          if (val.type !== "str") reject(node, "expected string for .length");
          helperDeps.set("utf16_units", helpers.utf16_units);
          return { text: "utf16_units(" + val.text + ")", type: "i64" };
        }
        reject(node, "unsupported member access in entry");
        break;
      }
      case "binary_expression": {
        const left = field(node, "left");
        const op = field(node, "operator")?.text;
        if (
          ["??", "||"].includes(op) &&
          field(left, "object")?.text === "process.env" &&
          !env.has("process") &&
          !imports.has("process")
        ) {
          const key = field(left, "property") ?? field(left, "index");
          if (key?.type !== "property_identifier" && key?.type !== "string")
            reject(left, "expected a literal environment variable name");
          const name =
            key.type === "string" ? stringValue(key, lang) : key.text;
          return this.emitEnv(name, field(node, "right"), op === "||");
        }
        const lhs = this.emitEntryExpr(
          left,
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        const rhs = this.emitEntryExpr(
          field(node, "right"),
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        if (op === "+" && lhs.type === "str" && rhs.type === "str") {
          return {
            text: `std.text.join([${lhs.text}, ${rhs.text}], "")`,
            type: "str",
          };
        }
        if (
          lhs.type === "i64" &&
          rhs.type === "i64" &&
          ["+", "-", "*"].includes(op)
        ) {
          return { text: `(${lhs.text} ${op} ${rhs.text})`, type: "i64" };
        }
        if (["===", "!==", "==", "!="].includes(op) && lhs.type === rhs.type) {
          return {
            text: `(${lhs.text} ${op.slice(0, 2)} ${rhs.text})`,
            type: "bool",
          };
        }
        if (
          lhs.type === "i64" &&
          rhs.type === "i64" &&
          ["<", ">", "<=", ">="].includes(op)
        ) {
          return { text: `(${lhs.text} ${op} ${rhs.text})`, type: "bool" };
        }
        if (
          lhs.type === "bool" &&
          rhs.type === "bool" &&
          ["&&", "||"].includes(op)
        ) {
          return { text: `(${lhs.text} ${op} ${rhs.text})`, type: "bool" };
        }
        reject(node, "unsupported binary op in entry: " + op);
        break;
      }
      case "ternary_expression": {
        const cond = this.emitEntryExpr(
          field(node, "condition"),
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        const yes = this.emitEntryExpr(
          field(node, "consequence"),
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        const no = this.emitEntryExpr(
          field(node, "alternative"),
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        if (cond.type !== "bool" || yes.type !== no.type)
          reject(node, "incompatible ternary in entry");
        return {
          text: `(if ${cond.text} { ${yes.text} } else { ${no.text} })`,
          type: yes.type,
        };
      }
      case "call_expression": {
        const fnNode = field(node, "function");
        const argsNodes = kids(field(node, "arguments"));
        if (this.isFsCall(fnNode, "readFileSync", env)) {
          if (
            argsNodes.length !== 2 ||
            argsNodes[1].type !== "string" ||
            !["utf8", "utf-8"].includes(stringValue(argsNodes[1], lang))
          )
            reject(node, "readFileSync expects a path and UTF-8 encoding");
          return this.emitRead(argsNodes[0], env, entryDeps, helperDeps);
        }
        if (
          (fnNode?.text === "String" || fnNode?.text === "str") &&
          argsNodes.length === 1
        ) {
          const arg = this.emitEntryExpr(
            argsNodes[0],
            env,
            imports,
            entryDeps,
            helperDeps,
            lang,
          );
          if (arg.type === "str") return arg;
          return { text: `"\${${arg.text}}"`, type: "str" };
        }
        if (
          (fnNode?.text === "Number" || fnNode?.text === "int") &&
          argsNodes.length === 1
        ) {
          const arg = this.emitEntryExpr(
            argsNodes[0],
            env,
            imports,
            entryDeps,
            helperDeps,
            lang,
          );
          if (arg.type === "i64") return arg;
          if (arg.type === "str") return this.emitParseInt(arg);
        }
        if (fnNode?.text === "len" && argsNodes.length === 1) {
          const arg = this.emitEntryExpr(
            argsNodes[0],
            env,
            imports,
            entryDeps,
            helperDeps,
            lang,
          );
          if (arg.type !== "str") reject(node, "len() expects a string");
          helperDeps.set("code_points", helpers.code_points);
          return { text: `code_points(${arg.text})`, type: "i64" };
        }
        const ref =
          fnNode?.type === "identifier" ? imports.get(fnNode.text) : null;
        if (ref) {
          const args = argsNodes.map((a) =>
            this.emitEntryExpr(a, env, imports, entryDeps, helperDeps),
          );
          const compiled = this.compileUnit(
            ref.file,
            ref.name,
            args.map((a) => a.type),
          );
          entryDeps.add(compiled.pkg);
          return {
            text: `${compiled.pkg}.port(${args.map((a) => a.text).join(", ")})`,
            type: compiled.type,
          };
        }
        reject(
          node,
          "unsupported call in entry: " + (fnNode?.text ?? node.type),
        );
        break;
      }
      default:
        reject(node, "unsupported expression in entry: " + node.type);
    }
  }

  emitStdinRead(state, indent) {
    const buf = "buf_" + state.idx++;
    const local = "stdin_" + state.idx++;
    this.fails.add("std.Malformed");
    return {
      local,
      lines: [
        `${indent}let ${buf} = std.bytes.Bytes.new()`,
        `${indent}while std.sys.Stdio.read_in(mut ${buf})? > 0 {}`,
        `${indent}let ${local}: str = ${buf}.to_str()?`,
      ],
    };
  }

  emitExitCode(stmt, code, state, indent) {
    state.hasExit = true;
    if (code.type !== "i64") reject(stmt, "exit expects an integer code");
    const tmp = "exit_" + state.idx++;
    return [
      `${indent}let ${tmp}: i64 = ${code.text}`,
      `${indent}return ${tmp}.to_u8()`,
    ];
  }

  emitArgvRead(state, index, fallback, indent) {
    const lines = [];
    if (!state.hasArgs) {
      lines.push(indent + "let args = std.os.args()");
      state.hasArgs = true;
    }
    const local = "arg_" + state.idx++;
    lines.push(
      `${indent}let ${local}: str = if args.len() > ${index} { args[${index}].clone() } else { ${fallback} }`,
    );
    return { local, lines };
  }

  emitEntryBlock(stmts, env, imports, entryDeps, helperDeps, state, indent) {
    const out = [];
    for (const raw of stmts) {
      if (raw.type === "import_statement") continue;
      const stmt = raw.type === "expression_statement" ? kids(raw)[0] : raw;
      if (stmt.type === "lexical_declaration") {
        const decl = kids(stmt)[0];
        const lhs = field(decl, "name");
        const rhs = field(decl, "value");
        // Pattern: const [a = "", b = ""] = process.argv.slice(2)
        if (
          lhs.type === "array_pattern" &&
          rhs.type === "call_expression" &&
          rhs.text.replace(/\s+/g, "").startsWith("process.argv.slice(2)")
        ) {
          if (!state.hasArgs) {
            out.push(indent + "let args = std.os.args()");
            state.hasArgs = true;
          }
          for (const [i, item] of kids(lhs).entries()) {
            let nameNode = item;
            let fallback = '""';
            if (item.type === "assignment_pattern") {
              nameNode = field(item, "left");
              const right = field(item, "right");
              fallback = literal(stringValue(right, "javascript"));
            }
            if (nameNode.type !== "identifier")
              reject(item, "expected identifier in argv destructuring");
            const local = "arg_" + state.idx++;
            out.push(
              `${indent}let ${local}: str = if args.len() > ${i} { args[${i}].clone() } else { ${fallback} }`,
            );
            env.set(nameNode.text, { text: local, type: "str" });
          }
          continue;
        }
        // Pattern: const a = process.argv[2] ?? "" / || ""
        if (lhs.type === "identifier") {
          const argvMatch =
            /^process\.argv\[(\d+)\]\s*(?:\?\?|\|\|)\s*(["'][^"']*["'])$/.exec(
              rhs.text.trim(),
            );
          if (argvMatch) {
            const index = Number(argvMatch[1]) - 2;
            ensure(index >= 0, "expected process.argv index >= 2");
            const read = this.emitArgvRead(
              state,
              index,
              literal(argvMatch[2].slice(1, -1)),
              indent,
            );
            out.push(...read.lines);
            env.set(lhs.text, { text: read.local, type: "str" });
            continue;
          }
          const stdinMatch =
            /^(?:fs\.)?readFileSync\(\s*0\s*,\s*["']utf-?8["']\s*\)$/.test(
              rhs.text.trim(),
            );
          if (stdinMatch) {
            const read = this.emitStdinRead(state, indent);
            out.push(...read.lines);
            env.set(lhs.text, { text: read.local, type: "str" });
            continue;
          }
          const val = this.emitEntryExpr(
            rhs,
            env,
            imports,
            entryDeps,
            helperDeps,
          );
          const local = "local_" + state.idx++;
          out.push(`${indent}let ${local}: ${val.type} = ${val.text}`);
          env.set(lhs.text, { text: local, type: val.type });
          continue;
        }
        reject(stmt, "unsupported entry declaration");
      }
      if (stmt.type === "call_expression") {
        const fn = field(stmt, "function");
        const fnText = fn.text;
        const args = kids(field(stmt, "arguments"));
        if (this.isFsCall(fn, "writeFileSync", env) && args.length === 2) {
          out.push(
            indent +
              this.emitWrite(args[0], args[1], env, entryDeps, helperDeps),
          );
          continue;
        }
        if (fnText === "process.stdout.write" && args.length === 1) {
          const text = this.emitString(args[0], env, entryDeps, helperDeps);
          out.push(`${indent}std.sys.Stdio.write_out(${text})?`);
          continue;
        }
        if (fnText === "console.log" && args.length === 1) {
          const val = this.emitEntryExpr(
            args[0],
            env,
            imports,
            entryDeps,
            helperDeps,
          );
          if (val.type === "str") {
            out.push(`${indent}std.sys.Stdio.write_out(${val.text})?`);
            out.push(`${indent}std.sys.Stdio.write_out("\\n")?`);
          } else {
            out.push(`${indent}std.sys.Stdio.write_out("\${${val.text}}\\n")?`);
          }
          continue;
        }
        if (fnText === "console.error" && args.length === 1) {
          const val = this.emitEntryExpr(
            args[0],
            env,
            imports,
            entryDeps,
            helperDeps,
          );
          const text = val.type === "str" ? val.text : `"\${${val.text}}"`;
          out.push(`${indent}std.sys.Stdio.eprintln(${text})`);
          continue;
        }
        if (fnText === "process.stderr.write" && args.length === 1) {
          const text = this.emitString(args[0], env, entryDeps, helperDeps);
          out.push(`${indent}std.sys.Stdio.write_err_bytes(${text})?`);
          continue;
        }
        if (fnText === "process.exit" && args.length <= 1) {
          const code = args.length
            ? this.emitEntryExpr(args[0], env, imports, entryDeps, helperDeps)
            : { text: "0", type: "i64" };
          out.push(...this.emitExitCode(stmt, code, state, indent));
          continue;
        }
        reject(stmt, "unsupported entry call: " + fnText);
      }
      if (stmt.type === "if_statement") {
        const cond = this.emitEntryExpr(
          field(stmt, "condition"),
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        if (cond.type !== "bool") reject(stmt, "if condition must be boolean");
        const yes = field(stmt, "consequence");
        const yesStmts = yes.type === "statement_block" ? kids(yes) : [yes];
        out.push(
          indent + "if " + cond.text + " {",
          ...this.emitEntryBlock(
            yesStmts,
            new Map(env),
            imports,
            entryDeps,
            helperDeps,
            state,
            indent + "    ",
          ),
        );
        const no = field(stmt, "alternative");
        if (no) {
          const innerNo = no.type === "else_clause" ? kids(no)[0] : no;
          const noStmts =
            innerNo.type === "statement_block" ? kids(innerNo) : [innerNo];
          out.push(
            indent + "} else {",
            ...this.emitEntryBlock(
              noStmts,
              new Map(env),
              imports,
              entryDeps,
              helperDeps,
              state,
              indent + "    ",
            ),
          );
        }
        out.push(indent + "}");
        continue;
      }
      reject(stmt, "unsupported entry statement: " + stmt.type);
    }
    return out;
  }

  emitPythonExpr(node, env, imports, entryDeps, helperDeps) {
    if (node.type === "call") {
      const fnNode = field(node, "function");
      const argsNodes = kids(field(node, "arguments"));
      if (
        ["os.environ.get", "os.getenv"].includes(fnNode.text) &&
        this.builtins.has("os") &&
        !env.has("os") &&
        !imports.has("os")
      ) {
        if (argsNodes.length !== 2 || argsNodes[0].type !== "string")
          reject(
            node,
            "expected a literal environment variable name and fallback",
          );
        return this.emitEnv(stringValue(argsNodes[0], "python"), argsNodes[1]);
      }
      const path = this.pathlibPath(fnNode, "read_text", env);
      if (path && argsNodes.length === 0)
        return this.emitRead(path, env, entryDeps, helperDeps);
      if (fnNode?.text === "str" && argsNodes.length === 1) {
        const arg = this.emitPythonExpr(
          argsNodes[0],
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        return arg.type === "str"
          ? arg
          : { text: `"\${${arg.text}}"`, type: "str" };
      }
      if (fnNode?.text === "int" && argsNodes.length === 1) {
        const arg = this.emitPythonExpr(
          argsNodes[0],
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        if (arg.type === "i64") return arg;
        if (arg.type === "str") return this.emitParseInt(arg);
      }
      if (fnNode?.text === "len" && argsNodes.length === 1) {
        const arg = this.emitPythonExpr(
          argsNodes[0],
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        if (arg.type !== "str") reject(node, "len() expects a string");
        helperDeps.set("code_points", helpers.code_points);
        return { text: `code_points(${arg.text})`, type: "i64" };
      }
      const ref =
        fnNode?.type === "identifier" ? imports.get(fnNode.text) : null;
      if (ref) {
        const args = argsNodes.map((a) =>
          this.emitPythonExpr(a, env, imports, entryDeps, helperDeps),
        );
        const compiled = this.compileUnit(
          ref.file,
          ref.name,
          args.map((a) => a.type),
        );
        entryDeps.add(compiled.pkg);
        return {
          text: `${compiled.pkg}.port(${args.map((a) => a.text).join(", ")})`,
          type: compiled.type,
        };
      }
      reject(
        node,
        "unsupported Python entry call: " + (fnNode?.text ?? node.type),
      );
    }
    if (node.type === "comparison_operator") {
      const terms = kids(node).map((n) =>
        this.emitPythonExpr(n, env, imports, entryDeps, helperDeps),
      );
      const ops = node.childrenForFieldName("operators");
      if (terms.length !== 2 || ops.length !== 1)
        reject(node, "unsupported Python comparison");
      return {
        text: `(${terms[0].text} ${ops[0].text} ${terms[1].text})`,
        type: "bool",
      };
    }
    if (node.type === "binary_operator") {
      const lhs = this.emitPythonExpr(
        field(node, "left"),
        env,
        imports,
        entryDeps,
        helperDeps,
      );
      const rhs = this.emitPythonExpr(
        field(node, "right"),
        env,
        imports,
        entryDeps,
        helperDeps,
      );
      const op = field(node, "operator")?.text;
      if (op === "+" && lhs.type === "str" && rhs.type === "str")
        return {
          text: `std.text.join([${lhs.text}, ${rhs.text}], "")`,
          type: "str",
        };
      if (
        lhs.type === "i64" &&
        rhs.type === "i64" &&
        ["+", "-", "*"].includes(op)
      )
        return { text: `(${lhs.text} ${op} ${rhs.text})`, type: "i64" };
      reject(node, "unsupported Python binary op: " + op);
    }
    if (node.type === "string")
      return { text: literal(stringValue(node, "python")), type: "str" };
    if (node.type === "integer")
      return { text: String(numberValue(node)), type: "i64" };
    if (node.type === "true" || node.type === "false")
      return { text: node.type.toLowerCase(), type: "bool" };
    if (node.type === "identifier") {
      const bound = env.get(node.text);
      if (!bound) reject(node, "unknown name in entry: " + node.text);
      return bound.type === "str"
        ? { text: bound.text + ".clone()", type: "str" }
        : bound;
    }
    if (node.type === "parenthesized_expression")
      return this.emitPythonExpr(
        kids(node)[0],
        env,
        imports,
        entryDeps,
        helperDeps,
      );
    reject(node, "unsupported Python entry expression: " + node.type);
  }

  emitPythonBlock(stmts, env, imports, entryDeps, helperDeps, state, indent) {
    const out = [];
    for (const raw of stmts) {
      if (
        raw.type === "import_statement" ||
        raw.type === "import_from_statement"
      )
        continue;
      const stmt = raw.type === "expression_statement" ? kids(raw)[0] : raw;
      if (stmt.type === "assignment") {
        const lhs = field(stmt, "left");
        const rhs = field(stmt, "right");
        if (lhs.type !== "identifier")
          reject(stmt, "expected single identifier in Python assignment");
        const rhsText = rhs.text.replace(/\s+/g, " ").trim();
        if (rhsText === "sys.stdin.read()") {
          const read = this.emitStdinRead(state, indent);
          out.push(...read.lines);
          env.set(lhs.text, { text: read.local, type: "str" });
          continue;
        }
        const argvCond =
          /^sys\.argv\[(\d+)\]\s+if\s+len\(sys\.argv\)\s*>\s*(\d+)\s+else\s+(["'][^"']*["'])$/.exec(
            rhsText,
          );
        const argvDirect = /^sys\.argv\[(\d+)\]$/.exec(rhsText);
        if (argvCond || argvDirect) {
          const idx = Number((argvCond ?? argvDirect)[1]) - 1;
          ensure(idx >= 0, "expected sys.argv index >= 1");
          const fallback = argvCond ? literal(argvCond[3].slice(1, -1)) : '""';
          const read = this.emitArgvRead(state, idx, fallback, indent);
          out.push(...read.lines);
          env.set(lhs.text, { text: read.local, type: "str" });
          continue;
        }
        const val = this.emitPythonExpr(
          rhs,
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        const local = "local_" + state.idx++;
        out.push(`${indent}let ${local}: ${val.type} = ${val.text}`);
        env.set(lhs.text, { text: local, type: val.type });
        continue;
      }
      if (stmt.type === "call") {
        const fn = field(stmt, "function");
        const fnText = fn.text;
        const args = kids(field(stmt, "arguments"));
        const path = this.pathlibPath(fn, "write_text", env);
        if (path && args.length === 1) {
          out.push(
            indent + this.emitWrite(path, args[0], env, entryDeps, helperDeps),
          );
          continue;
        }
        if (fnText === "print" && args.length === 1) {
          const val = this.emitPythonExpr(
            args[0],
            env,
            imports,
            entryDeps,
            helperDeps,
          );
          if (val.type === "str") {
            out.push(`${indent}std.sys.Stdio.write_out(${val.text})?`);
            out.push(`${indent}std.sys.Stdio.write_out("\\n")?`);
          } else {
            out.push(`${indent}std.sys.Stdio.write_out("\${${val.text}}\\n")?`);
          }
          continue;
        }
        if (fnText === "sys.stdout.write" && args.length === 1) {
          const text = this.emitString(args[0], env, entryDeps, helperDeps);
          out.push(`${indent}std.sys.Stdio.write_out(${text})?`);
          continue;
        }
        if (fnText === "sys.stderr.write" && args.length === 1) {
          const text = this.emitString(args[0], env, entryDeps, helperDeps);
          out.push(`${indent}std.sys.Stdio.write_err_bytes(${text})?`);
          continue;
        }
        if (fnText === "sys.exit" && args.length <= 1) {
          const code = args.length
            ? this.emitPythonExpr(args[0], env, imports, entryDeps, helperDeps)
            : { text: "0", type: "i64" };
          out.push(...this.emitExitCode(stmt, code, state, indent));
          continue;
        }
        reject(stmt, "unsupported Python entry call: " + fnText);
      }
      if (stmt.type === "if_statement") {
        const cond = this.emitPythonExpr(
          field(stmt, "condition"),
          env,
          imports,
          entryDeps,
          helperDeps,
        );
        if (cond.type !== "bool") reject(stmt, "if condition must be boolean");
        const yes = field(stmt, "consequence");
        out.push(
          indent + "if " + cond.text + " {",
          ...this.emitPythonBlock(
            kids(yes),
            new Map(env),
            imports,
            entryDeps,
            helperDeps,
            state,
            indent + "    ",
          ),
        );
        const no = field(stmt, "alternative");
        if (no) {
          const noBody = field(no, "body") ?? no;
          out.push(
            indent + "} else {",
            ...this.emitPythonBlock(
              kids(noBody),
              new Map(env),
              imports,
              entryDeps,
              helperDeps,
              state,
              indent + "    ",
            ),
          );
        }
        out.push(indent + "}");
        continue;
      }
      reject(stmt, "unsupported Python entry statement: " + stmt.type);
    }
    return out;
  }

  buildMain() {
    const parsed = this.parsed;
    const imports = this.imports;
    const entryDeps = new Set();
    const helperDeps = new Map();
    const state = {
      hasArgs: false,
      hasExit: false,
      idx: 0,
    };
    const body =
      parsed.language === "python"
        ? this.emitPythonBlock(
            kids(parsed.root),
            new Map(),
            imports,
            entryDeps,
            helperDeps,
            state,
            "    ",
          )
        : this.emitEntryBlock(
            kids(parsed.root),
            new Map(),
            imports,
            entryDeps,
            helperDeps,
            state,
            "    ",
          );
    if (state.hasExit && !body.at(-1)?.trimStart().startsWith("return ")) {
      body.push("    return 0");
    }
    if (state.hasArgs) this.needs.add("std.sys.Env");
    const ret = state.hasExit ? " -> u8" : "";
    const mainCode = [
      "namespace " + this.appName,
      "",
      ...(helperDeps.size ? [...helperDeps.values(), ""] : []),
      `pub fn main()${ret} needs { ${[...this.needs].join(", ")} } fails { ${[...this.fails].join(", ")} } {`,
      ...body,
      "}",
      "",
    ].join("\n");
    return { mainCode, entryDeps };
  }
}

export function buildMain(parsed, imports, appName, compileUnit) {
  return new EntryEmitter(parsed, imports, appName, compileUnit).buildMain();
}
