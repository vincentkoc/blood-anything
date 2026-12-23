"""Conservative lowering of a single typed Python return expression."""

import ast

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


def translate(source, name, types, result):
    if source.suffix != ".py":
        raise ValueError(
            "--draft supports Python only; omit it for an agent-ready stub"
        )
    definitions = [
        f
        for f in ast.parse(source.read_bytes()).body
        if isinstance(f, ast.FunctionDef) and f.name == name
    ]
    if len(definitions) != 1 or definitions[0].decorator_list:
        raise ValueError("draft needs a unique undecorated function")
    fn = definitions[0]
    params = fn.args.posonlyargs + fn.args.args
    env = {
        arg.arg: (f"a{i}", kind)
        for i, (arg, kind) in enumerate(zip(params, types, strict=True))
    }
    body = fn.body[1:] if ast.get_docstring(fn) is not None else fn.body
    if len(body) != 1 or not isinstance(body[0], ast.Return):
        raise ValueError(
            "draft needs a single return expression; omit --draft to port manually"
        )

    def emit(node):
        if isinstance(node, ast.Name) and node.id in env:
            arg, kind = env[node.id]
            # A Blood read parameter cannot move into an owned result.
            return (f"{arg}.clone()" if kind == "str" else arg), kind
        if isinstance(node, ast.Constant):
            if type(node.value) is bool:
                return str(node.value).lower(), "bool"
            if type(node.value) is int and 0 <= node.value < 2**31:
                return str(node.value), "i64"
        if isinstance(node, ast.UnaryOp):
            arg, kind = emit(node.operand)
            if isinstance(node.op, ast.Not) and kind == "bool":
                return f"(!{arg})", kind
            if isinstance(node.op, ast.USub) and kind == "i64":
                return f"(-{arg})", kind
        if isinstance(node, ast.BinOp) and type(node.op) in _ARITH:
            left, lt = emit(node.left)
            right, rt = emit(node.right)
            if lt == rt == "i64":
                return f"({left} {_ARITH[type(node.op)]} {right})", lt
        if isinstance(node, ast.Compare) and len(node.ops) == 1:
            left, lt = emit(node.left)
            right, rt = emit(node.comparators[0])
            op = _COMPARE.get(type(node.ops[0]))
            if op and lt == rt and (lt == "i64" or op in ("==", "!=")):
                return f"({left} {op} {right})", "bool"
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
                return f"if {test} {{ {yes} }} else {{ {no} }}", yt
        raise ValueError(
            f"cannot draft {type(node).__name__}; omit --draft to port manually"
        )

    code, kind = emit(body[0].value)
    if kind != result:
        raise ValueError("draft type differs from recorded result")
    return signature(types, result) + " {\n    " + code + "\n}\n"
