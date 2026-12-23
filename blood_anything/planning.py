"""Read-only answers for choosing and resuming a conversion."""

import json
from collections import Counter
from pathlib import Path

from . import bridge, draft, evidence, native, parsers, runtime, sources, unit


def _classify(path, row, explicit):
    risks = set(row["risks"])
    blockers = risks & {
        "async",
        "generator",
        "external state",
        "mutation",
        "incomplete body",
    }
    if blockers or not row["params"]:
        return "outside_contract", ", ".join(
            sorted(blockers)
        ) or "no positional arguments"
    try:
        types, result = bridge.signature(path, row["name"], explicit)
    except bridge.NeedTypes as exc:
        return "needs_types", str(exc)
    except ValueError as exc:
        return "outside_contract", str(exc)
    row["signature"] = native.signature(types, result)
    try:
        draft.translate(path, row["name"], types, result)
    except parsers.MissingParser as exc:
        return "needs_parser", str(exc)
    except draft.Unsupported as exc:
        return "manual", str(exc)
    return "automatic", "static translation available; still requires a native gate"


def plan(root, name=None, explicit=None):
    """Classify only discoverable candidates. Never execute a source module."""
    if root.is_symlink() or not root.exists():
        raise ValueError("expected a source file or project directory")
    if explicit and (not name or not root.is_file()):
        raise ValueError("use --types only with a file and --function")
    base = root.parent if root.is_file() else root
    entries, skipped = [], []
    for row in sources.analyze(root, diagnostics=skipped):
        if name and row["name"] != name:
            continue
        path = base / row["path"]
        try:
            decision, reason = _classify(path, row, explicit)
        except (OSError, ValueError, SyntaxError, RecursionError) as exc:
            decision, reason = "unreadable", str(exc)
        entries.append({**row, "decision": decision, "reason": reason})
    if root.is_file() and skipped:
        raise ValueError(f"cannot read {root.name} ({skipped[0]['reason']})")
    if name and not entries:
        raise ValueError(f"no discoverable function named {name}")
    return {
        "status": "OK",
        "root": str(base),
        "entries": entries,
        "skipped": sorted(skipped, key=lambda note: note["path"]),
        "counts": dict(Counter(entry["decision"] for entry in entries)),
    }


def brief(root):
    """Summarize a directory without executing source or returning private calls."""
    root = Path(root)
    info = {"status": "OK", "directory": str(root)}

    def step(stage, reason, command=None, flags=()):
        argv = ["blood-anything", command, str(root), *flags] if command else None
        return {**info, "stage": stage, "reason": reason, "argv": argv}

    if not (root / "record.json").is_file():
        if not (root / "bridge.json").is_file():
            raise ValueError(
                "expected a function workspace with bridge.json or record.json"
            )
        meta = json.loads((root / "bridge.json").read_bytes())
        if not isinstance(meta, dict) or meta.get("schema") != 1:
            raise ValueError("invalid bridge format")
        if unit.digest((root / meta["source"]).read_bytes()) != meta["sha256"]:
            raise ValueError("source changed since bridge")
        info.update(
            function=meta["function"],
            source=meta["source"],
            signature=native.signature(meta["types"], meta["result"]),
        )
        return step(
            "record", "review the proposed inputs before running the original", "record"
        )
    target = unit.load(root)
    info.update(
        function=target.name,
        source=json.loads((root / "record.json").read_bytes())["source"],
        signature=native.signature(target.types, target.result),
        calls=len(target.rows),
        int_range=target.limits,
        properties=list(target.properties or {}),
        native_tests=target.tests is not None,
        coverage_warnings=evidence.coverage(root)["warnings"],
    )
    if b"TODO_PORT" in target.code:
        return step("implement", "read PORT.md and implement port.blood")
    if not (root / "gate.json").is_file():
        return step("gate", "no verdict yet", "gate")
    report = json.loads((root / "gate.json").read_bytes())
    if not isinstance(report, dict) or report.get("schema") != 1:
        raise ValueError("invalid gate format")
    verdict = report.get("status")
    info["last_gate"] = verdict
    if verdict == "RUNNING":
        return step("incomplete", "check whether the previous gate is still running")
    flags = []
    for key, flag in [("seed", "--seed"), ("requested_per_group", "--count")]:
        if type(report.get(key)) is int:
            flags.extend([flag, str(report[key])])
    if verdict == "ERROR":
        return step(
            "diagnose",
            "inspect the local gate error, fix the cause and retry",
            "gate",
            flags,
        )
    if verdict not in {"PASS", "FAIL"}:
        raise ValueError("invalid gate verdict")
    if any(report.get(key) != value for key, value in target.hashes.items()):
        return step("recheck", "workspace changed since the last gate", "gate", flags)
    info.update(
        groups=report["groups"], matched=report["matched"], total=report["total"]
    )
    if verdict == "FAIL":
        if "first_violation" in report:
            failure = report["first_violation"]
            reason = f"property {failure['property']} failed on the {failure['side']}"
        else:
            reason = f"{report['first_mismatch']['group']} mismatch; inspect the counterexample in gate.json"
        return step("repair", reason, "gate", flags)
    try:
        unit.approved(root)
    except (ValueError, OSError) as exc:
        return step("recheck", str(exc), "gate")
    mode, gate_id = runtime.route(root)
    info["mode"] = mode
    if gate_id and gate_id != report["gate_id"]:
        return step(
            "review_route",
            "bound callers refer to an older gate; review routing before changing it",
        )
    return step("passed", "the latest passing binary matches the workspace")
