"""Capture a baseline once; validate it on each fresh comparison."""

import json
import secrets
import tempfile
from pathlib import Path

from . import bridge, cases, native, properties, sources
from .unit import digest, load, publish, result_type, save, write


def record(
    source, name, inputs, dest, auto=False, *, script=None, port=None, limits=None
):
    if dest.exists():
        raise ValueError(f"{dest} already exists; choose a new directory")
    source = source.resolve(strict=True)
    meta = {**bridge.metadata(source, name, dest), "int_range": limits}
    rows = cases.load(inputs) if inputs else None
    rows, baseline = bridge.capture(source, meta, rows, script)
    types, result = baseline["types"], baseline["result"]
    if limits and "i64" not in types:
        raise ValueError("--int-range requires integer inputs")
    code = bridge.implementation(source, name, types, result, auto, port)
    info = bridge.scaffold(dest, meta, rows, types, result, code)
    save(dest / "record.json", baseline)
    return {"status": "RECORDED", **info}


def convert(
    source,
    name,
    dest,
    *,
    explicit=None,
    inputs=None,
    script=None,
    port=None,
    limits=None,
    tests=None,
    rules=None,
    count=50,
    seed=None,
):
    if inputs and script:
        raise ValueError("choose --from-tests or --cases")
    if type(count) is not int or not 1 <= count <= 1000:
        raise ValueError("--count must be between 1 and 1000")
    test_code = tests.read_bytes() if tests else None
    try:
        info = bridge.create(
            source, name, dest, explicit, inputs, not port, port, limits
        )
    except bridge.NeedTypes:
        if explicit or not (inputs or script):
            raise
        info = record(
            source,
            name,
            inputs,
            dest,
            not port,
            script=script,
            port=port,
            limits=limits,
        )
    else:
        info = bridge.record_existing(dest, script)
    info.update(translation="supplied" if port else "automatic")
    if test_code is not None:
        write(dest / "port_tests.blood", test_code)
    if rules:
        checked = properties.freeze(dest, rules)
        if checked["status"] == "FAIL":
            return {**info, **checked}
    return {**info, **check(dest, "gate", count, seed)}


def check(dest, command, count=50, seed=None):
    if command not in {"gate", "build", "diff"}:
        raise ValueError(f"unknown check: {command}")
    if command != "gate":
        return compare(load(dest), command, count, seed)
    seed = seed if seed is not None else secrets.randbits(32)
    receipt = dest / "gate.json"
    if not (dest / "record.json").is_file():
        raise ValueError("no recording; run record before gate")
    return publish(
        receipt,
        lambda: compare(load(dest), command, count, seed),
        seed=seed,
        requested_per_group=count,
    )


def _held_out(target, count, seed):
    if type(count) is not int or not 1 <= count <= 1000:
        raise ValueError("--count must be between 1 and 1000")
    cuts = sources.boundaries(target.source, target.name)
    fresh, near = cases.generate(
        target.rows, count, seed, limits=target.limits, boundaries=cuts
    )
    return fresh, near, len(cuts)


def approved_inputs(target, report):
    """Recreate the exact calls, including any language-specific cut points."""
    fresh, near, _ = _held_out(target, report["requested_per_group"], report["seed"])
    inputs = target.rows + fresh + near
    if digest(json.dumps(inputs).encode()) != report.get("probes_sha256"):
        raise ValueError("cannot reproduce the approved inputs; run gate again")
    return inputs


def compare(unit, command, count, seed):
    if b"TODO_PORT" in unit.code:
        raise ValueError("implement port.blood before checking")
    report = {"status": "BUILT", "schema": 1, **unit.hashes}
    fresh, near = [], []
    if command in {"diff", "gate"}:
        report["int_range"] = unit.limits
    if command == "gate":
        fresh, near, cut_count = _held_out(unit, count, seed)
        size = cases.domain_size(unit.types, unit.limits)
        report.update(boundary_count=cut_count, domain_size=size)
        if not fresh and not near and len(set(map(tuple, unit.rows))) != size:
            raise ValueError("no held-out cases generated")
        report.update(
            seed=seed, requested_per_group=count, gate_id=secrets.token_hex(16)
        )
    groups = {"recorded": len(unit.rows), "fresh": len(fresh), "near": len(near)}
    inputs = unit.rows + fresh + near
    if command == "gate":
        report["probes_sha256"] = digest(json.dumps(inputs).encode())
    with tempfile.TemporaryDirectory(prefix="blood-anything-") as tmp:
        directory = Path(tmp)
        if unit.tests is not None:
            (directory / "port_tests.blood").write_bytes(unit.tests)
        report["compiler"] = native.compile_port(
            directory, unit.code.decode(), unit.types, unit.result
        )
        binary = (directory / "runner").read_bytes()
        report["binary_sha256"] = digest(binary)
        if command == "build":
            unit.verify()
            return report
        if command == "gate":
            report["native_tests"] = unit.tests is not None
            if unit.tests is not None:
                report["native_test_count"] = native.test_port(directory)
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
    if unit.properties is not None:
        report["properties"] = list(unit.properties)
        violation = properties.evaluate(
            unit.properties, inputs, expected, "original"
        ) or properties.evaluate(unit.properties, inputs, actual, "port")
        if violation:
            report.update(status="FAIL", first_violation=violation)
    if failures:
        report.update(first_mismatch=failures[0], mismatches=failures[:10])
    elif command == "gate" and report["status"] == "PASS":
        unit.runtime.mkdir(mode=0o700, exist_ok=True)
        write(unit.runtime / "runner", binary, executable=True)
    return report
