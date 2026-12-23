"""Run planted faults through real compiler, gate and consumer paths."""

import json
import tempfile
from pathlib import Path

from . import properties, runtime, unit, workflow

_SOURCE = "def fee(n, member): return 0 if member or n >= 5000 else 795\n"
_INPUTS = [[4999, False], [7500, False], [0, True]]
_PREFIX = "pub fn port(n: i64, member: bool) -> i64 { "
_BAD = {
    "off-by-one": "if member || n > 5000 { 0 } else { 795 }",
    "hard-coded-table": "if n == 4999 && !member { 795 } else { 0 }",
    "ignored-membership": "if n >= 5000 { 0 } else { 795 }",
    "wrong-price": "if member || n >= 5000 { 0 } else { 759 }",
}


def run():
    checks = []

    def expect(name, ok):
        checks.append({"name": name, "passed": bool(ok)})

    def refused(name, operation, reason):
        try:
            operation()
        except ValueError as exc:
            expect(name, reason in str(exc))
        else:
            expect(name, False)

    with tempfile.TemporaryDirectory(prefix="blood-selftest-") as tmp:
        root = Path(tmp)
        source = root / "fees.py"
        source.write_text(_SOURCE)
        cases = root / "inputs.json"
        unit.save(cases, _INPUTS)
        port = root / "fees"
        workflow.record(source, "fee", cases, port, True)
        code = port / "port.blood"
        good = code.read_bytes()

        def gate():
            return workflow.check(port, "gate", 50, 42)

        def use():
            return runtime.call(port, _INPUTS)

        refused("ungated-call", use, "run gate")
        for name, body in _BAD.items():
            code.write_text(_PREFIX + body + " }\n")
            report = gate()
            hidden = name in ("hard-coded-table", "off-by-one")
            ok = (
                report["status"] == "FAIL"
                and (report["first_mismatch"]["group"] != "recorded") == hidden
            )
            if name == "off-by-one":
                ok &= report["first_mismatch"]["args"] == [5000, False]
            expect(name, ok)
        refused("failed-gate-call", use, "did not pass")
        code.write_text("TODO_PORT")
        refused("unfinished", gate, "implement")
        code.write_text("pub fn port(BROKEN")
        refused("cannot-build", gate, "blood exited")
        code.write_text(_PREFIX + "needs { std.sys.Stdio } 0 }")
        refused("effects", gate, "effect")
        code.write_bytes(good)
        rules = root / "rules.json"
        unit.save(rules, {"always-free": "result == 0"})
        expect("bad-property", properties.freeze(port, rules)["status"] == "FAIL")
        unit.save(rules, {"fee": "result in [0, 795]"})
        properties.freeze(port, rules)
        report = gate()
        expect("good-port", report["status"] == "PASS" and report["matched"] == 103)
        expect("native-call", use() == [795, 0, 0])
        refused("bad-types", lambda: runtime.call(port, [[0, 1]]), "types")
        for name, path, reason in [
            ("changed-source", source, "source changed"),
            ("changed-port", code, "stale gate"),
            ("changed-recording", port / "record.json", "stale gate"),
            ("changed-runner", port / ".blood" / "runner", "changed native runner"),
        ]:
            data = path.read_bytes()
            path.write_bytes(data + b" ")
            refused(name, use, reason)
            path.write_bytes(data)
        unit.save(port / "cases.json", _INPUTS[::-1])
        refused("changed-inputs", use, "cases changed")
        expect("error-invalidation", _invalidated(gate, port))
    return {
        "status": "PASS" if all(c["passed"] for c in checks) else "FAIL",
        "passed": sum(c["passed"] for c in checks),
        "total": len(checks),
        "checks": checks,
    }


def _invalidated(gate, port):
    try:
        gate()
    except ValueError:
        return json.loads((port / "gate.json").read_bytes())["status"] == "ERROR"
    return False
