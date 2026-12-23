"""Turn an approved port into a self-contained Blood dependency."""

import re
import tempfile
from pathlib import Path

from . import native, unit, workflow


def _check_consumer(files, name, target, report):
    # Rebuild the package in a separate namespace. The extra driver is temporary.
    with tempfile.TemporaryDirectory(prefix="blood-library-") as tmp:
        root = Path(tmp)
        lib = root / name
        driver = root / "replay"
        lib.mkdir()
        driver.mkdir()
        for path, data in files.items():
            (lib / path).write_bytes(data)
        (root / "workspace.blood").write_text(
            f'Workspace {{ members: ["{name}", "replay"] }}\n'
        )
        (driver / "package.blood").write_text(f"""Package {{
    name: "replay"
    entry: "replay.main"
    deps: [Dep {{ name: "{name}", source: .Path {{ path: "../{name}" }}, caps: [] }}]
}}
""")
        (driver / "main.blood").write_text(
            native.harness("", target.types, target.result, entry=f"{name}.port"),
            encoding="utf-8",
        )
        version = native.run(["blood", "--version"], root, 10).strip()
        if version != report["compiler"]:
            raise ValueError("compiler changed since approval; run gate again")
        rows = workflow.approved_inputs(target, report)
        native.run(["blood", "check"], root, 120)
        native.run(["blood", "lint"], root, 120)
        native.run(["blood", "build", "replay.main", "-o", "runner"], root, 120)
        expected = native.replay(target.runtime, rows, target.result)
        values = native.replay(root, rows, target.result)
        if expected[: len(target.rows)] != target.expected or values != expected:
            raise ValueError("library consumer differs from the approved port")
        return len(values)


def export(directory, dest, name="converted"):
    if dest.exists() or dest.is_symlink():
        raise ValueError(f"{dest} already exists; choose a new directory")
    if not re.fullmatch(r"[a-z][a-z0-9_]*", name) or name in {"std", "replay"}:
        raise ValueError("use a lowercase Blood package name other than std or replay")
    target, report = unit.approved(directory)
    files = {
        "package.blood": f'Package {{ name: "{name}", version: "0.1.0", caps: [] }}\n'.encode(),
        "lib.blood": f"namespace {name}\n\n".encode() + target.code,
    }
    matched = _check_consumer(files, name, target, report)
    if unit.approved(directory)[1]["gate_id"] != report["gate_id"]:
        raise ValueError("gate changed during library verification")
    contract = {
        "schema": 1,
        "entry": f"{name}.port",
        "inputs": target.types,
        "result": target.result,
        "int_range": target.limits,
        "compiler": report["compiler"],
        "gate_id": report["gate_id"],
        "consumer_matches": matched,
        "files": {path: unit.digest(data) for path, data in files.items()},
    }
    dest.mkdir(mode=0o700, parents=True)
    for path, data in files.items():
        unit.write(dest / path, data)
    unit.save(dest / "contract.json", contract)
    return {"status": "EXPORTED", "directory": str(dest), **contract}
