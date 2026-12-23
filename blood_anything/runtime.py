"""Opt-in Python cutover. No monkeypatching, source edits or implicit fallback."""

import inspect
import json
import subprocess
import warnings
from functools import wraps
from pathlib import Path

from . import native, unit


def switch(directory, mode):
    root = Path(directory).resolve()
    path = root / ".blood" / "route.json"
    if mode == "original":
        path.unlink(missing_ok=True)
    elif mode in ("shadow", "native"):
        target, report = unit.approved(root)
        if target.source.suffix != ".py":
            raise ValueError(
                "routing needs a Python original; use call for other languages"
            )
        unit.save(path, {"mode": mode, "gate_id": report["gate_id"]})
    else:
        raise ValueError("unknown routing mode")
    return {"status": "OK", "mode": mode}


def route(root):
    try:
        routing = json.loads((root / ".blood" / "route.json").read_bytes())
    except FileNotFoundError:
        return "original", None
    if (
        not isinstance(routing, dict)
        or routing.get("mode") not in ("shadow", "native")
        or not routing.get("gate_id")
    ):
        raise ValueError("invalid route; disable and enable again")
    return routing["mode"], routing["gate_id"]


def replay(target, rows):
    target.validate(rows)
    results = native.replay(target.runtime, rows, target.result)
    unit.result_type(results, len(rows))
    return results


def call(root, rows):
    target, _ = unit.approved(Path(root))
    return replay(target, rows)


def bind(original, directory):
    """Wrap one Python function at its call site. Re-read routing on each call."""
    root = Path(directory).resolve()
    signature = inspect.signature(original)
    source = inspect.getsourcefile(original)
    if not source or not inspect.isfunction(original):
        raise ValueError("bind needs a Python source function")
    source = Path(source).resolve()
    original_digest = unit.digest(source.read_bytes())

    @wraps(original)
    def invoke(*args, **kwargs):
        mode, gate_id = route(root)
        if mode == "original":
            return original(*args, **kwargs)

        def candidate():
            target, report = unit.approved(root)
            if gate_id != report["gate_id"]:
                raise ValueError("gate changed; review and enable again")
            if (
                source != target.source
                or original.__qualname__ != target.name
                or original_digest != target.hashes["source_sha256"]
            ):
                raise ValueError("binding does not match the recorded Python function")
            bound = signature.bind(*args, **kwargs)
            bound.apply_defaults()
            return replay(target, [list(bound.args)])[0]

        if mode == "native":
            return candidate()
        expected = original(*args, **kwargs)
        try:
            actual = candidate()
        except (
            OSError,
            ValueError,
            KeyError,
            TypeError,
            subprocess.SubprocessError,
        ) as exc:
            warnings.warn(f"Blood shadow error: {exc}", RuntimeWarning, stacklevel=2)
        else:
            if type(actual) is not type(expected) or actual != expected:
                warnings.warn("Blood shadow mismatch", RuntimeWarning, stacklevel=2)
        return expected

    return invoke


def export(directory, dest):
    """Copy a tested executable and its public wire contract, never the cases."""
    target, report = unit.approved(directory)
    if dest.exists():
        raise ValueError(f"{dest} already exists; choose a new directory")
    binary = (target.runtime / "runner").read_bytes()
    if unit.digest(binary) != report["binary_sha256"]:
        raise ValueError("runner changed during export")
    binding = Path(__file__).with_name("binding.mjs").read_bytes()
    contract = {
        "schema": 1,
        "inputs": target.types,
        "result": target.result,
        "int_range": target.limits,
        "binary_sha256": report["binary_sha256"],
        "compiler": report["compiler"],
        "gate_id": report["gate_id"],
    }
    dest.mkdir(mode=0o700, parents=True)
    unit.write(dest / "runner", binary, executable=True)
    unit.write(dest / "index.mjs", binding)
    unit.save(dest / "contract.json", contract)
    return {"status": "EXPORTED", "directory": str(dest), **contract}
