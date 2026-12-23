"""Capture a baseline once; validate it on each fresh comparison."""

import hashlib
import json
import os
import secrets
import tempfile
from pathlib import Path

from . import cases, draft, native, sources


def digest(data):
    return hashlib.sha256(data).hexdigest()


def result_type(values, length):
    if not isinstance(values, list) or len(values) != length or not values:
        raise ValueError("expected one result per input")
    kind = type(values[0])
    if kind not in (str, bool, int) or any(type(v) is not kind for v in values):
        raise ValueError("need a single scalar result type across all calls")
    return {str: "str", bool: "bool", int: "i64"}[kind]


def record(source, name, inputs, dest, auto=False):
    if dest.exists():
        raise ValueError(f"{dest} already exists; choose a new directory")
    source = source.resolve(strict=True)
    before = digest(source.read_bytes())
    rows = cases.load(inputs)
    types = cases.types_of(rows)
    values = sources.observe(source, name, rows)
    if digest(source.read_bytes()) != before:
        raise ValueError("source changed while recording")
    result = result_type(values, len(rows))
    meta = {
        "schema": 1,
        "source": os.path.relpath(source, dest.resolve()),
        "function": name,
        "sha256": before,
        "inputs_sha256": digest(json.dumps(rows).encode()),
        "expected": values,
    }
    signature = native.signature(types, result)
    guide = f"""# Port `{name}` to Blood

Read `{meta["source"]}` and `cases.json`. Implement `{signature}` in `port.blood`.
Use idiomatic Blood, no namespace or main; the runner supplies both. Helpers are OK.
Do not edit the source, fixtures or recording; do not special-case examples or call
the original. Preserve edge cases, not just the happy path. No external services.
Run `blood-anything diff .` then `blood-anything gate .` from this directory.
Investigate the first counterexample, rerun its seed, then try a new seed.
If the function is partial or depends on its environment, stop and describe the
missing contract. A pass is evidence on sampled inputs, not a proof or switch-over.
"""
    code = (
        draft.translate(source, name, types, result)
        if auto
        else signature
        + " {\n    // Implement the original function here.\n    TODO_PORT\n}\n"
    )
    dest.mkdir(parents=True)
    for file, obj in [("cases.json", rows), ("record.json", meta)]:
        (dest / file).write_text(json.dumps(obj, indent=2) + "\n", encoding="utf-8")
    (dest / "port.blood").write_text(code, encoding="utf-8")
    (dest / "PORT.md").write_text(guide, encoding="utf-8")
    return {
        "status": "RECORDED",
        "directory": str(dest),
        "calls": len(rows),
        "signature": signature,
    }


def check(dest, command, count=50, seed=None):
    raw = (dest / "record.json").read_bytes()
    meta = json.loads(raw)
    if not isinstance(meta, dict) or meta.get("schema") != 1:
        raise ValueError("invalid recording format")
    rows = cases.load(dest / "cases.json")
    if digest(json.dumps(rows).encode()) != meta.get("inputs_sha256"):
        raise ValueError("cases changed since recording; record into a new directory")
    types = cases.types_of(rows)
    result = result_type(meta.get("expected"), len(rows))
    source = (dest / meta["source"]).resolve(strict=True)
    if digest(source.read_bytes()) != meta["sha256"]:
        raise ValueError("source changed since recording; record into a new directory")
    code = (dest / "port.blood").read_bytes()
    if b"TODO_PORT" in code:
        raise ValueError("implement port.blood before checking")
    report = {
        "status": "BUILT",
        "source_sha256": meta["sha256"],
        "port_sha256": digest(code),
        "recording_sha256": digest(raw),
        "cases_sha256": digest(json.dumps(rows).encode()),
    }
    with tempfile.TemporaryDirectory(prefix="blood-anything-") as tmp:
        directory = Path(tmp)
        report["compiler"] = native.compile_port(
            directory, code.decode(), types, result
        )
        if command == "build":
            return report
        fresh, near = [], []
        if command == "gate":
            if not 1 <= count <= 1000:
                raise ValueError("--count must be between 1 and 1000")
            seed = seed if seed is not None else secrets.randbits(32)
            fresh, near = cases.generate(rows, count, seed)
            if not fresh and not near and not all(t == "bool" for t in types):
                raise ValueError("no held-out cases generated")
            report.update(seed=seed, requested_per_group=count)
        groups = {"recorded": len(rows), "fresh": len(fresh), "near": len(near)}
        inputs = rows + fresh + near
        expected = sources.observe(source, meta["function"], inputs)
        if (
            result_type(expected, len(inputs)) != result
            or expected[: len(rows)] != meta["expected"]
        ):
            raise ValueError("original no longer matches its recording or return type")
        actual = native.replay(directory, inputs, result)
    if (
        digest(source.read_bytes()) != meta["sha256"]
        or code != (dest / "port.blood").read_bytes()
    ):
        raise ValueError("source or port changed during comparison")
    mismatches = [
        i for i, (a, b) in enumerate(zip(expected, actual, strict=True)) if a != b
    ]
    report.update(
        status="FAIL" if mismatches else "PASS",
        groups=groups,
        matched=len(inputs) - len(mismatches),
        total=len(inputs),
    )
    if mismatches:
        i = mismatches[0]
        group = (
            "recorded"
            if i < len(rows)
            else "fresh"
            if i < len(rows) + len(fresh)
            else "near"
        )
        report["first_mismatch"] = {
            "group": group,
            "args": inputs[i],
            "expected": expected[i],
            "actual": actual[i],
        }
    return report
