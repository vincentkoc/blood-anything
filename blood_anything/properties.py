"""A small predicate language over a call and its result. No Python execution."""

import ast
import json
import operator

from . import unit

_OPS = {
    ast.Lt: operator.lt,
    ast.LtE: operator.le,
    ast.Gt: operator.gt,
    ast.GtE: operator.ge,
    ast.Eq: operator.eq,
    ast.NotEq: operator.ne,
}


def _predicate(node, env):
    def read(child):
        return _predicate(child, env)

    if isinstance(node, ast.Name) and node.id in env:
        return env[node.id]
    if isinstance(node, ast.Constant) and type(node.value) in (str, bool, int):
        return node.value
    if isinstance(node, (ast.Tuple, ast.List)):
        return tuple(map(read, node.elts))
    if isinstance(node, ast.UnaryOp):
        value = read(node.operand)
        if isinstance(node.op, ast.USub) and type(value) is int:
            return -value
        if isinstance(node.op, ast.Not) and type(value) is bool:
            return not value
    if (
        isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id == "len"
        and len(node.args) == 1
        and not node.keywords
    ):
        return len(read(node.args[0]))
    if isinstance(node, ast.BoolOp):
        parts = list(map(read, node.values))
        if all(type(p) is bool for p in parts):
            return (all if isinstance(node.op, ast.And) else any)(parts)
    if isinstance(node, ast.Compare):
        left = read(node.left)
        passed = True
        for op, child in zip(node.ops, node.comparators, strict=True):
            right = read(child)
            if isinstance(op, (ast.In, ast.NotIn)):
                if isinstance(right, tuple) and any(
                    type(v) is not type(left) for v in right
                ):
                    raise ValueError("mixed membership types")
                passed &= (left in right) != isinstance(op, ast.NotIn)
            elif (
                type(op) in _OPS
                and type(left) is type(right)
                and type(left) in (int, str, bool)
            ):
                passed &= _OPS[type(op)](left, right)
            else:
                raise ValueError("unsupported comparison or mixed types")
            left = right
        return passed
    raise ValueError(f"unsupported predicate: {type(node).__name__}")


def evaluate(properties, rows, values, side):
    if not isinstance(properties, dict) or not properties:
        raise ValueError("expected a nonempty object of named predicates")
    for name, predicate in properties.items():
        if not name or not isinstance(predicate, str) or len(predicate) > 512:
            raise ValueError("expected named expressions up to 512 characters")
        try:
            expr = ast.parse(predicate, mode="eval").body
            if not any(
                isinstance(n, ast.Name) and n.id == "result" for n in ast.walk(expr)
            ):
                raise ValueError("property must refer to result")
            for args, result in zip(rows, values, strict=True):
                env = {f"a{i}": v for i, v in enumerate(args)}
                outcome = _predicate(expr, {**env, "result": result})
                if type(outcome) is not bool:
                    raise ValueError("property must return a boolean")
                if not outcome:
                    return {
                        "property": name,
                        "side": side,
                        "args": args,
                        "result": result,
                    }
        except (SyntaxError, TypeError, ValueError, RecursionError) as exc:
            raise ValueError(f"invalid property {name}: {exc}") from exc
    return None


def freeze(root, path):
    target = unit.load(root)
    if target.properties is not None:
        raise ValueError(
            "properties already frozen; start a new recording to replace them"
        )
    rules = json.loads(path.read_bytes())
    violation = evaluate(rules, target.rows, target.expected, "original")
    if violation:
        return {"status": "FAIL", "first_violation": violation}
    record = root / "record.json"
    meta = json.loads(record.read_bytes())
    target.verify()
    unit.save(record, {**meta, "properties": rules})
    return {"status": "FROZEN", "properties": list(rules), "recorded": len(target.rows)}
