"""A frozen view of a recording and the files consulted by a gate."""

import hashlib
import json
import os
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

from . import cases


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write(path, data, *, executable=False):
    """Publish only complete files, including across interrupted builds."""
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        temp = Path(stream.name)
        try:
            stream.write(data)
            stream.close()
            if executable:
                temp.chmod(0o700)
            temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)


def save(path, obj):
    write(path, (json.dumps(obj, indent=2, allow_nan=False) + "\n").encode())


def publish(path, operation, **context):
    """An interrupted or failed recheck must never leave the old PASS in place."""
    save(path, {"schema": 1, "status": "RUNNING", **context})
    try:
        report = operation()
    except (
        OSError,
        ValueError,
        KeyError,
        TypeError,
        subprocess.SubprocessError,
    ) as exc:
        save(path, {"schema": 1, "status": "ERROR", "error": str(exc), **context})
        raise
    save(path, report)
    return report


def result_type(values, length):
    if not isinstance(values, list) or len(values) != length or not values:
        raise ValueError("expected one result per input")
    kind = type(values[0])
    if kind not in (str, bool, int) or any(type(v) is not kind for v in values):
        raise ValueError("need a single scalar result type across all calls")
    if kind is int and any(not -(2**31) <= v < 2**31 for v in values):
        raise ValueError("expected signed 32-bit results")
    if kind is str:
        for value in values:
            value.encode()
    return {str: "str", bool: "bool", int: "i64"}[kind]


@dataclass(frozen=True)
class Unit:
    root: Path
    source: Path
    name: str
    rows: list
    types: list
    expected: list
    result: str
    code: bytes
    hashes: dict
    properties: dict | None
    tests: bytes | None
    limits: list | None

    @property
    def runtime(self):
        return self.root / ".blood"

    def verify(self):
        if self.hashes != load(self.root).hashes:
            raise ValueError("recording or port changed during comparison")

    def validate(self, rows):
        cases.validate_range(rows, self.limits)
        if cases.types_of(rows) != self.types:
            raise ValueError(f"expected arguments of types {self.types}")


def load(root):
    root = root.resolve(strict=True)
    raw = (root / "record.json").read_bytes()
    meta = json.loads(raw)
    if not isinstance(meta, dict) or meta.get("schema") != 1:
        raise ValueError("invalid recording format")
    rows = cases.load(root / "cases.json")
    cases_sha = digest(json.dumps(rows).encode())
    if cases_sha != meta.get("inputs_sha256"):
        raise ValueError("cases changed since recording; record into a new directory")
    cases.validate_range(rows, meta.get("int_range"))
    result = result_type(meta.get("expected"), len(rows))
    source = (root / meta["source"]).resolve(strict=True)
    if digest(source.read_bytes()) != meta["sha256"]:
        raise ValueError("source changed since recording; record into a new directory")
    code = (root / "port.blood").read_bytes()
    tests = root / "port_tests.blood"
    tests = tests.read_bytes() if tests.is_file() else None
    hashes = {
        "tests_sha256": digest(tests) if tests is not None else None,
        "source_sha256": meta["sha256"],
        "port_sha256": digest(code),
        "recording_sha256": digest(raw),
        "cases_sha256": cases_sha,
    }
    return Unit(
        root,
        source,
        meta["function"],
        rows,
        cases.types_of(rows),
        meta["expected"],
        result,
        code,
        hashes,
        meta.get("properties"),
        tests,
        meta.get("int_range"),
    )


def approved(root):
    """Consumers can run only the binary that passed this recording's last gate."""
    unit = load(root)
    path = unit.root / "gate.json"
    if not path.is_file():
        raise ValueError("run gate before using the port")
    report = json.loads(path.read_bytes())
    if (
        not isinstance(report, dict)
        or report.get("schema") != 1
        or report.get("status") != "PASS"
    ):
        raise ValueError("latest gate did not pass")
    if any(report.get(k) != v for k, v in unit.hashes.items()):
        raise ValueError("stale gate: recording or port changed")
    binary = unit.runtime / "runner"
    if (
        not binary.is_file()
        or not os.access(binary, os.X_OK)
        or digest(binary.read_bytes()) != report.get("binary_sha256")
    ):
        raise ValueError("missing or changed native runner; run gate again")
    return unit, report
