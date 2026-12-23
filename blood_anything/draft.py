"""Lower a small, typed statement tree to readable Blood. Never evaluate source."""

import ast
import json
from dataclasses import dataclass

from .native import signature

_COMPARE = {
    ast.Eq: "==",
    ast.NotEq: "!=",
    ast.Lt: "<",
    ast.LtE: "<=",
    ast.Gt: ">",
    ast.GtE: ">=",
}
_ARITH = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*"}
_HELPERS = {
    "code_points": """priv fn code_points(text: str) -> i64 {
    let count: i64 = 0
    for cp in text.chars() { count = count + 1 }
    count
}""",
    "utf16_units": """priv fn utf16_units(text: str) -> i64 {
    let count: i64 = 0
    for cp in text.chars() {
        count = count + (if cp >= 65536 { 2 } else { 1 })
    }
    count
}""",
    "floor_div": """priv fn floor_div(n: i64, d: i64) -> i64 {
    let q = n / d
    let r = n % d
    if r != 0 && ((r < 0) != (d < 0)) { q - 1 } else { q }
}""",
    "floor_mod": """priv fn floor_mod(n: i64, d: i64) -> i64 {
    let r = n % d
    if r != 0 && ((r < 0) != (d < 0)) { r + d } else { r }
}""",
}


class Unsupported(ValueError):
    """A hand port is needed. Keep source locations for the agent brief."""


def refuse(node, reason=None):
    line = getattr(node, "lineno", None)
    where = f" at line {line}" if line else ""
    message = reason or type(node).__name__
    raise Unsupported(f"cannot draft{where}: {message}")


@dataclass
class Function:
    name: str
    params: list[str]
    body: list[ast.stmt]
    language: str
    declarations: dict[str, ast.FunctionDef] | None = None


def python_function(fn, declarations):
    if fn.decorator_list or fn.args.vararg or fn.args.kwarg or fn.args.kwonlyargs:
        refuse(fn, "expected an undecorated function with fixed positional arguments")
    params = [p.arg for p in fn.args.posonlyargs + fn.args.args]
    body = fn.body[1:] if ast.get_docstring(fn) is not None else fn.body
    return Function(fn.name, params, body, "python", declarations)


def parse(source, name):
    if source.suffix != ".py":
        from .parsers import parse_foreign

        return parse_foreign(source, name)
    try:
        module = ast.parse(source.read_bytes())
    except SyntaxError as exc:
        raise Unsupported(
            f"cannot parse Python at line {exc.lineno}: {exc.msg}"
        ) from exc
    declarations = {}
    for item in module.body:
        if isinstance(item, ast.FunctionDef):
            declarations[item.name] = item if item.name not in declarations else None
    if not declarations.get(name):
        raise Unsupported("cannot draft: expected one top-level synchronous function")
    return python_function(declarations[name], declarations)


def _literal(node):
    value = node.value
    if type(value) is bool:
        return str(value).lower(), "bool"
    if type(value) is int and -(2**31) <= value < 2**31:
        return str(value), "i64"
    if type(value) is str:
        if any(ord(ch) < 32 and ch not in "\n\r\t" for ch in value):
            refuse(node, "unsupported control character in string")
        # Blood interpolates a single dollar, even inside generated literals.
        return json.dumps(value, ensure_ascii=False).replace("$", "$$"), "str"
    refuse(node, "expected a scalar literal")


def _nonzero_integer(node):
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
        node = node.operand
    return (
        isinstance(node, ast.Constant) and type(node.value) is int and node.value != 0
    )


class Emitter:
    def __init__(self):
        self.helpers = {}
        self.active = set()
        self.functions = {}

    def generate(self, fn, types, result):
        code = self.function(fn, types, result, "port")
        return "\n\n".join([*self.helpers.values(), code]) + "\n"

    def function(self, fn, types, result, symbol):
        if len(fn.params) != len(types) or len(set(fn.params)) != len(types):
            raise Unsupported(
                f"cannot draft {fn.name}: wrong arity or duplicate parameters"
            )
        self.active.add(fn.name)
        env = {
            name: (f"a{i}", kind)
            for i, (name, kind) in enumerate(zip(fn.params, types, strict=True))
        }
        body = self.block(fn, fn.body, env, result, 1)
        self.active.remove(fn.name)
        header = signature(types, result)
        if symbol != "port":
            header = header.replace("pub fn port(", f"priv fn {symbol}(")
        return header + " {\n" + "\n".join(body) + "\n}"

    def block(self, fn, body, env, result, depth):
        if not body:
            raise Unsupported(f"cannot draft {fn.name}: every path must return a value")
        lines = []
        indent = "    " * depth
        for index, stmt in enumerate(body):
            last = index + 1 == len(body)
            if isinstance(stmt, (ast.Assign, ast.AnnAssign)):
                targets = (
                    stmt.targets if isinstance(stmt, ast.Assign) else [stmt.target]
                )
                if (
                    len(targets) != 1
                    or not isinstance(targets[0], ast.Name)
                    or stmt.value is None
                ):
                    refuse(stmt, "expected a local assignment")
                value, kind = self.expr(fn, stmt.value, env)
                variable = f"v{depth}_{index}"
                env[targets[0].id] = variable, kind
                lines.append(f"{indent}let {variable}: {kind} = {value}")
            elif isinstance(stmt, ast.Return) and stmt.value is not None:
                if not last:
                    refuse(stmt, "unreachable statements after return")
                value, kind = self.expr(fn, stmt.value, env)
                if kind != result:
                    refuse(stmt, f"return type {kind} differs from {result}")
                lines.append(f"{indent}return {value}")
                return lines
            elif isinstance(stmt, ast.If):
                condition, kind = self.expr(fn, stmt.test, env)
                if kind != "bool":
                    refuse(stmt.test, "condition needs a boolean")
                lines.append(f"{indent}if {condition} {{")
                lines.extend(self.block(fn, stmt.body, env.copy(), result, depth + 1))
                if stmt.orelse:
                    if not last:
                        refuse(stmt, "unreachable statements after returning branches")
                    lines.append(indent + "} else {")
                    lines.extend(
                        self.block(fn, stmt.orelse, env.copy(), result, depth + 1)
                    )
                    lines.append(indent + "}")
                    return lines
                lines.append(indent + "}")
            else:
                refuse(stmt)
        refuse(body[-1], "every path must return a value")

    def expr(self, fn, node, env):
        def emit(child):
            return self.expr(fn, child, env)

        if isinstance(node, ast.Name):
            if node.id not in env:
                refuse(node, f"nonlocal name {node.id}")
            value, kind = env[node.id]
            return (f"{value}.clone()" if kind == "str" else value), kind
        if isinstance(node, ast.Constant):
            return _literal(node)
        if isinstance(node, ast.UnaryOp):
            if (
                isinstance(node.op, ast.USub)
                and isinstance(node.operand, ast.Constant)
                and node.operand.value == 2**31
            ):
                return "-2147483648", "i64"
            arg, kind = emit(node.operand)
            if isinstance(node.op, ast.Not) and kind == "bool":
                return f"(!{arg})", kind
            if isinstance(node.op, ast.USub) and kind == "i64":
                return f"(-{arg})", kind
        if isinstance(node, ast.BinOp):
            left, lt = emit(node.left)
            right, rt = emit(node.right)
            if lt == rt == "str" and isinstance(node.op, ast.Add):
                return f'std.text.join([{left}, {right}], "")', "str"
            if lt == rt == "i64":
                if type(node.op) in _ARITH:
                    return f"({left} {_ARITH[type(node.op)]} {right})", lt
                if isinstance(node.op, (ast.FloorDiv, ast.Mod, ast.Div)):
                    if not _nonzero_integer(node.right):
                        refuse(node, "division needs a nonzero literal divisor")
                    if fn.language in {"python", "ruby"} and not isinstance(
                        node.op, ast.Div
                    ):
                        helper = (
                            "floor_div"
                            if isinstance(node.op, ast.FloorDiv)
                            else "floor_mod"
                        )
                        self.helpers[helper] = _HELPERS[helper]
                        return f"{helper}({left}, {right})", "i64"
                    if fn.language == "go" or (
                        fn.language == "js" and isinstance(node.op, ast.Mod)
                    ):
                        op = "%" if isinstance(node.op, ast.Mod) else "/"
                        return f"({left} {op} {right})", lt
        if isinstance(node, ast.Compare):
            left, lt = emit(node.left)
            parts = []
            for operation, other in zip(node.ops, node.comparators, strict=True):
                right, rt = emit(other)
                op = _COMPARE.get(type(operation))
                if isinstance(operation, (ast.In, ast.NotIn)) and lt == rt == "str":
                    prefix = "!" if isinstance(operation, ast.NotIn) else ""
                    parts.append(f"{prefix}{right}.contains({left})")
                elif op and lt == rt and (lt == "i64" or op in ("==", "!=")):
                    parts.append(f"({left} {op} {right})")
                else:
                    refuse(node, "incompatible comparison")
                left, lt = right, rt
            return "(" + " && ".join(parts) + ")", "bool"
        if isinstance(node, ast.BoolOp):
            parts = [emit(v) for v in node.values]
            if all(t == "bool" for _, t in parts):
                op = " && " if isinstance(node.op, ast.And) else " || "
                return "(" + op.join(code for code, _ in parts) + ")", "bool"
        if isinstance(node, ast.IfExp):
            test, tt = emit(node.test)
            yes, yt = emit(node.body)
            no, nt = emit(node.orelse)
            if tt == "bool" and yt == nt:
                return f"(if {test} {{ {yes} }} else {{ {no} }})", yt
        if isinstance(node, ast.Call) and not node.keywords:
            return self.call(fn, node, env)
        refuse(node)

    def call(self, fn, node, env):
        args = [self.expr(fn, arg, env) for arg in node.args]
        values = [value for value, _ in args]
        kinds = [kind for _, kind in args]
        if isinstance(node.func, ast.Attribute):
            receiver, kind = self.expr(fn, node.func.value, env)
            method = node.func.attr
            if (
                kind == "str"
                and kinds == ["str"]
                and method in ("startswith", "endswith", "contains")
            ):
                if method == "contains" and fn.language == "python":
                    refuse(node)
                blood = {
                    "startswith": "starts_with",
                    "endswith": "ends_with",
                    "contains": "contains",
                }[method]
                return f"{receiver}.{blood}({values[0]})", "bool"
            if kind == "str" and method == "replace" and kinds == ["str", "str"]:
                if not isinstance(node.args[0], ast.Constant) or not node.args[0].value:
                    refuse(node, "replacement needs a nonempty literal search string")
                return f"{receiver}.replace({values[0]}, {values[1]})", "str"
        if not isinstance(node.func, ast.Name) or node.func.id in env:
            refuse(node)
        name = node.func.id
        if fn.declarations and name in fn.declarations:
            if name in self.active:
                refuse(node, "recursive helper")
            definition = fn.declarations[name]
            if not definition or not definition.returns:
                refuse(node, "helper needs a unique annotated return type")
            result = {"int": "i64", "str": "str", "bool": "bool"}.get(
                ast.unparse(definition.returns).strip("'\"")
            )
            if not result:
                refuse(node, "helper result is not scalar")
            key = (name, *kinds)
            if key not in self.functions:
                symbol = f"helper_{len(self.functions)}"
                self.functions[key] = symbol
                helper = python_function(definition, fn.declarations)
                self.helpers[key] = self.function(helper, kinds, result, symbol)
            return f"{self.functions[key]}({', '.join(values)})", result
        if name in ("min", "max") and kinds == ["i64", "i64"]:
            return f"std.num.{name}({', '.join(values)})", "i64"
        if name == "abs" and kinds == ["i64"]:
            self.helpers["absolute"] = (
                "priv fn absolute(n: i64) -> i64 {\n    if n < 0 { -n } else { n }\n}"
            )
            return f"absolute({values[0]})", "i64"
        if name == "len" and kinds == ["str"]:
            if fn.language == "go":
                return f"{values[0]}.len().to_i64()", "i64"
            helper = "utf16_units" if fn.language == "js" else "code_points"
            self.helpers[helper] = _HELPERS[helper]
            return f"{helper}({values[0]})", "i64"
        refuse(node, f"unsupported call {name}")


def translate(source, name, types, result):
    return Emitter().generate(parse(source, name), types, result)
