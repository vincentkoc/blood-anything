"""Build a typed workspace without importing the original."""

import ast
import itertools
import json
import os
import re

from . import adapters, cases, draft, native, sources, unit, workload

ALIASES = {
    "bool": "bool",
    "boolean": "bool",
    "int": "i64",
    "int32": "i64",
    "int64": "i64",
    "number": "i64",
    "i64": "i64",
    "str": "str",
    "string": "str",
}
SAMPLES = {
    "bool": [False, True],
    "i64": [0, 1, -1, 10],
    "str": ["", "a", "猫", "a b", "<&>"],
}


class NeedTypes(ValueError):
    """No complete static signature. Explicit calls can supply evidence instead."""


def signature(source, name, explicit=None):
    if explicit:
        left, arrow, right = explicit.partition("->")
        if not arrow:
            raise ValueError("expected --types 'i64,bool->i64'")
        params = left.split(",")
    elif source.suffix == ".py":
        try:
            matches = [
                f
                for f in ast.parse(source.read_bytes()).body
                if isinstance(f, ast.FunctionDef) and f.name == name
            ]
        except SyntaxError as exc:
            raise ValueError(f"cannot parse Python source: {exc}") from exc
        if len(matches) != 1:
            raise ValueError("expected one synchronous top-level function")
        fn = matches[0]
        if fn.args.vararg or fn.args.kwarg or fn.args.kwonlyargs:
            raise ValueError("expected fixed positional parameters")

        def annotation(node):
            return ast.unparse(node).strip("'\"") if node else ""

        params = [annotation(p.annotation) for p in fn.args.posonlyargs + fn.args.args]
        right = annotation(fn.returns)
    elif source.suffix == ".go":
        matches = [
            m for m in adapters.GO_FN.finditer(source.read_text()) if m[1] == name
        ]
        if len(matches) != 1:
            raise ValueError("expected one standalone Go function")
        _, params, right = adapters.go_types(matches[0])
    elif source.suffix in {".ts", ".mts"}:
        code = sources._MASK.sub(" ", source.read_text(encoding="utf-8"))
        match = re.search(
            r"\bexport\s+function\s+"
            + re.escape(name)
            + r"\s*\(([^()]*)\)\s*:\s*(\w+)\s*\{",
            code,
        )
        if not match:
            match = re.search(
                r"\bexport\s+(?:let|const)\s+"
                + re.escape(name)
                + r"\s*=\s*\(([^()]*)\)\s*:\s*(\w+)\s*=>",
                code,
            )
        if not match:
            raise NeedTypes("provide --types or --cases for an unannotated function")
        params = [arg.partition(":")[2] for arg in match[1].split(",") if arg.strip()]
        right = match[2]
    elif source.suffix in {".js", ".mjs", ".rb"}:
        raise NeedTypes("supply --types 'i64,bool->i64' or --cases for this source")
    else:
        raise ValueError(f"unsupported source extension: {source.suffix}")
    if not params:
        raise ValueError("expected at least one parameter")
    if not explicit and not all([*params, right]):
        raise NeedTypes("missing annotations; provide --types, --cases or --from-tests")
    try:
        return [ALIASES[p.strip()] for p in params], ALIASES[right.strip()]
    except KeyError as exc:
        raise ValueError("need scalar annotations or --types 'i64,bool->i64'") from exc


def samples(types, limits=None):
    lo, hi = cases.validate_range([], limits)
    options = SAMPLES
    if limits:
        options = {
            **SAMPLES,
            "i64": list(
                dict.fromkeys(v for v in (lo, hi, *SAMPLES["i64"]) if lo <= v <= hi)
            ),
        }
    pools = [options[t] for t in types]
    # Ensure even late columns vary before sampling the Cartesian product.
    rows = [
        [pool[i % len(pool)] for pool in pools] for i in range(max(map(len, pools)))
    ]
    rows.extend(itertools.islice(itertools.product(*pools), 24))
    return [list(row) for row in dict.fromkeys(map(tuple, rows))]


def metadata(source, name, dest):
    return {
        "schema": 1,
        "source": os.path.relpath(source, dest.resolve()),
        "function": name,
        "sha256": unit.digest(source.read_bytes()),
    }


def scaffold(dest, meta, rows, types, result, code):
    signature = native.signature(types, result)
    guide = f"""# Port `{meta["function"]}` to Blood

Read `{meta["source"]}` and `cases.json`. If there is no `record.json`, review the
sample inputs and run `blood-anything record .` first. Implement `{signature}`
in `port.blood`. The runner supplies its namespace and main. Helpers are OK.
Keep the source and baseline unchanged. Do not special-case examples, call
the original, perform I/O or use external services.

From this directory run `blood-anything diff .` then `blood-anything gate .`.
Investigate the first counterexample, rerun its seed, then try a new seed.
If the function is partial or depends on its environment, stop and describe the
missing contract. Inspect `gate.json` before any caller switch.
"""
    dest.mkdir(mode=0o700, parents=True)
    unit.save(dest / "cases.json", rows)
    unit.write(dest / "port.blood", code)
    unit.write(dest / "PORT.md", guide.encode())
    return {"directory": str(dest), "signature": signature, "calls": len(rows)}


def implementation(source, name, types, result, auto, port):
    if auto and port:
        raise ValueError("choose either --draft or --port")
    if port:
        return port.read_bytes()
    if auto:
        return draft.translate(source, name, types, result).encode()
    return (
        native.signature(types, result)
        + " {\n    // Implement the original function here.\n    TODO_PORT\n}\n"
    ).encode()


def create(
    source, name, dest, explicit=None, inputs=None, auto=False, port=None, limits=None
):
    if dest.exists():
        raise ValueError(f"{dest} already exists; choose a new directory")
    source = source.resolve(strict=True)
    meta = metadata(source, name, dest)
    types, result = signature(source, name, explicit)
    if limits and "i64" not in types:
        raise ValueError("--int-range requires integer inputs")
    meta["int_range"] = limits
    rows = cases.load(inputs) if inputs else samples(types, limits)
    cases.validate_range(rows, limits)
    if cases.types_of(rows) != types:
        raise ValueError("case arguments do not match declared types")
    code = implementation(source, name, types, result, auto, port)
    info = scaffold(dest, meta, rows, types, result, code)
    unit.save(dest / "bridge.json", {**meta, "types": types, "result": result})
    return {"status": "BRIDGED", **info}


def observe(source, meta, rows):
    if unit.digest(source.read_bytes()) != meta["sha256"]:
        raise ValueError("source changed since bridge")
    cases.validate_range(rows, meta.get("int_range"))
    values = sources.observe(source, meta["function"], rows)
    if unit.digest(source.read_bytes()) != meta["sha256"]:
        raise ValueError("source changed while recording")
    result = unit.result_type(values, len(rows))
    if result != meta.get("result", result):
        raise ValueError("original result does not match the declared type")
    return {
        **meta,
        "expected": values,
        "inputs_sha256": unit.digest(json.dumps(rows).encode()),
    }


def capture(source, meta, rows, script=None):
    if script:
        if unit.digest(source.read_bytes()) != meta["sha256"]:
            raise ValueError("source changed since bridge")
        rows, observed, workload_sha = workload.capture(
            script, source, meta["function"]
        )
        meta = {**meta, "workload_sha256": workload_sha}
    types = cases.types_of(rows)
    if types != meta.get("types", types):
        raise ValueError("case arguments do not match declared types")
    baseline = observe(source, meta, rows)
    result = unit.result_type(baseline["expected"], len(rows))
    if script and (
        unit.result_type(observed, len(rows)) != result
        or observed != baseline["expected"]
    ):
        raise ValueError("could not reproduce workload results in a fresh interpreter")
    return rows, {**baseline, "types": types, "result": result}


def record_existing(dest, script=None):
    if (dest / "record.json").exists():
        raise ValueError("already recorded; choose a new directory")
    meta = json.loads((dest / "bridge.json").read_bytes())
    source = (dest / meta["source"]).resolve(strict=True)
    rows = None if script else cases.load(dest / "cases.json")
    rows, baseline = capture(source, meta, rows, script)
    if script:
        unit.save(dest / "cases.json", rows)
    unit.save(dest / "record.json", baseline)
    return {
        "status": "RECORDED",
        "directory": str(dest),
        "calls": len(rows),
        "signature": native.signature(meta["types"], meta["result"]),
    }
