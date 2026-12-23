"""Capture a baseline once; validate it on each fresh comparison."""

import json
import os
import secrets
import subprocess
import tempfile
from pathlib import Path

from . import cases, draft, native, sources
from .unit import digest, load, result_type, save, write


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
    dest.mkdir(parents=True, mode=0o700)
    for file, obj in [("cases.json", rows), ("record.json", meta)]:
        save(dest / file, obj)
    (dest / "port.blood").write_text(code, encoding="utf-8")
    (dest / "PORT.md").write_text(guide, encoding="utf-8")
    return {
        "status": "RECORDED",
        "directory": str(dest),
        "calls": len(rows),
        "signature": signature,
    }


def check(dest, command, count=50, seed=None):
    if command not in {"gate", "build", "diff"}:
        raise ValueError(f"unknown check: {command}")
    if command != "gate":
        return compare(load(dest), command, count, seed)
    seed = seed if seed is not None else secrets.randbits(32)
    receipt = dest / "gate.json"
    if not (dest / "record.json").is_file():
        raise ValueError("no recording; run record before gate")
    save(receipt, {"schema": 1, "status": "RUNNING", "seed": seed})
    try:
        report = compare(load(dest), command, count, seed)
    except (
        OSError,
        ValueError,
        KeyError,
        TypeError,
        subprocess.SubprocessError,
    ) as exc:
        save(receipt, {"schema": 1, "status": "ERROR", "error": str(exc), "seed": seed})
        raise
    save(receipt, report)
    return report


def compare(unit, command, count, seed):
    if b"TODO_PORT" in unit.code:
        raise ValueError("implement port.blood before checking")
    report = {"status": "BUILT", "schema": 1, **unit.hashes}
    fresh, near = [], []
    if command == "gate":
        if not 1 <= count <= 1000:
            raise ValueError("--count must be between 1 and 1000")
        fresh, near = cases.generate(unit.rows, count, seed)
        if not fresh and not near and not all(t == "bool" for t in unit.types):
            raise ValueError("no held-out cases generated")
        report.update(
            seed=seed, requested_per_group=count, gate_id=secrets.token_hex(16)
        )
    groups = {"recorded": len(unit.rows), "fresh": len(fresh), "near": len(near)}
    inputs = unit.rows + fresh + near
    with tempfile.TemporaryDirectory(prefix="blood-anything-") as tmp:
        directory = Path(tmp)
        report["compiler"] = native.compile_port(
            directory, unit.code.decode(), unit.types, unit.result
        )
        binary = (directory / "runner").read_bytes()
        report["binary_sha256"] = digest(binary)
        if command == "build":
            unit.verify()
            return report
        expected = sources.observe(unit.source, unit.name, inputs)
        if (
            result_type(expected, len(inputs)) != unit.result
            or expected[: len(unit.rows)] != unit.expected
        ):
            raise ValueError("original no longer matches its recording or return type")
        if command == "gate":
            # Include a duplicate even when there is just one recorded call.
            again = sources.observe(unit.source, unit.name, inputs[::-1] + inputs[:1])
            if (
                result_type(again, len(inputs) + 1) != unit.result
                or again != expected[::-1] + expected[:1]
            ):
                raise ValueError("original is unstable across calls or input order")
            report["repeatable"] = True
        actual = native.replay(directory, inputs, unit.result)
        unit.verify()
        if binary != (directory / "runner").read_bytes():
            raise ValueError("native runner changed during comparison")
    failures = []
    offset = 0
    matched = {}
    for group, size in groups.items():
        matched[group] = 0
        for i in range(offset, offset + size):
            if actual[i] == expected[i]:
                matched[group] += 1
            else:
                failures.append(
                    {
                        "group": group,
                        "args": inputs[i],
                        "expected": expected[i],
                        "actual": actual[i],
                    }
                )
        offset += size
    report.update(
        status="FAIL" if failures else "PASS",
        groups=groups,
        matched_by_group=matched,
        matched=sum(matched.values()),
        total=len(inputs),
        distinct=len(set(map(tuple, inputs))),
    )
    if failures:
        report.update(first_mismatch=failures[0], mismatches=failures[:10])
    elif command == "gate":
        unit.runtime.mkdir(mode=0o700, exist_ok=True)
        write(unit.runtime / "runner", binary, executable=True)
    return report
