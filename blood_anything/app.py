"""Exact CLI and loopback HTTP contracts over explicit, trusted fixtures."""

import base64
import http.client
import json
import os
import selectors
import subprocess
import tempfile
import time
from pathlib import Path

from . import native, unit


def _strings(value):
    return isinstance(value, list) and all(isinstance(v, str) for v in value)


def _port(value):
    if type(value) is not int or not 1 <= value <= 65535:
        raise ValueError("expected a loopback port between 1 and 65535")
    return value


def validate(spec):
    if not isinstance(spec, dict) or spec.get("kind") not in ("cli", "http"):
        raise ValueError("app kind must be cli or http")
    rows = spec.get("cases")
    if (
        not isinstance(rows, list)
        or not rows
        or not all(isinstance(c, dict) for c in rows)
    ):
        raise ValueError("expected a nonempty list of app cases")
    if spec["kind"] == "cli":
        if (
            set(spec) != {"kind", "command", "cases"}
            or not _strings(spec["command"])
            or not spec["command"]
        ):
            raise ValueError("expected a command array")
        for c in rows:
            if (
                set(c) - {"args", "stdin"}
                or not _strings(c.get("args", []))
                or not isinstance(c.get("stdin", ""), str)
            ):
                raise ValueError("CLI cases accept string args and text stdin")
    else:
        _port(spec.get("port"))
        if set(spec) - {"kind", "port", "cases", "compare_headers"} or not _strings(
            spec.get("compare_headers", [])
        ):
            raise ValueError("expected port, cases and optional compare_headers")
        for c in rows:
            path = c.get("path")
            if (
                set(c) - {"path", "body", "method", "headers"}
                or not isinstance(path, str)
                or not path.startswith("/")
                or path.startswith("//")
                or c.get("method", "GET")
                not in ("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE")
                or not isinstance(c.get("body", ""), str)
                or not isinstance(c.get("headers", {}), dict)
                or not all(isinstance(v, str) for v in c.get("headers", {}).values())
            ):
                raise ValueError(
                    "expected an HTTP method, local path and optional text body and headers"
                )


def _bytes(data):
    return base64.b64encode(data).decode("ascii")


def observe(spec, cwd, *, command=None, port=None):
    validate(spec)
    results = []
    for case in spec["cases"]:
        if spec["kind"] == "cli":
            child = subprocess.run(
                [*(command or spec["command"]), *case.get("args", [])],
                cwd=cwd,
                input=case.get("stdin", "").encode(),
                capture_output=True,
                check=False,
                timeout=30,
            )
            if child.returncode < 0:
                raise ValueError(f"CLI terminated by signal {-child.returncode}")
            results.append(
                {
                    "exit": child.returncode,
                    "stdout": _bytes(child.stdout),
                    "stderr": _bytes(child.stderr),
                }
            )
        else:
            conn = http.client.HTTPConnection(
                "127.0.0.1", _port(spec["port"] if port is None else port), timeout=15
            )
            try:
                body = case["body"].encode() if "body" in case else None
                conn.request(
                    case.get("method", "GET"),
                    case["path"],
                    body,
                    case.get("headers", {}),
                )
                response = conn.getresponse()
                names = spec.get("compare_headers", ["content-type", "location"])
                results.append(
                    {
                        "status": response.status,
                        "headers": {
                            k.lower(): response.headers.get_all(k, []) for k in names
                        },
                        "body": _bytes(response.read()),
                    }
                )
            except http.client.HTTPException as exc:
                raise ValueError(f"HTTP replay failed: {exc}") from exc
            finally:
                conn.close()
    return results


def record(manifest, dest):
    if dest.exists():
        raise ValueError("choose a new app recording directory")
    manifest = manifest.resolve(strict=True)
    raw = manifest.read_bytes()
    spec = json.loads(raw)
    expected = observe(spec, manifest.parent)
    if raw != manifest.read_bytes():
        raise ValueError("manifest changed during recording")
    dest.mkdir(mode=0o700, parents=True)
    unit.save(
        dest / "app.json",
        {
            "schema": 1,
            "manifest": os.path.relpath(manifest, dest.resolve()),
            "sha256": unit.digest(raw),
            "expected": expected,
        },
    )
    return {
        "status": "RECORDED",
        "kind": spec["kind"],
        "cases": len(expected),
        "directory": str(dest),
    }


def _first(expected, actual):
    for index, (a, b) in enumerate(zip(expected, actual, strict=True)):
        if a == b:
            continue
        for field in a:
            if a[field] == b[field]:
                continue
            detail = {"case": index + 1, "field": field}
            if field in {"stdout", "stderr", "body"}:
                left, right = (
                    base64.b64decode(v[field], validate=True) for v in (a, b)
                )
                offset = next(
                    (i for i, (x, y) in enumerate(zip(left, right)) if x != y),
                    min(len(left), len(right)),
                )
                detail.update(
                    byte_offset=offset,
                    expected_bytes=len(left),
                    actual_bytes=len(right),
                )
            else:
                detail.update(expected=a[field], actual=b[field])
            return detail
        raise ValueError("invalid observation shape")
    return None


def _read_port(pipe):
    """The child announces its ephemeral loopback port on the first line."""
    deadline = time.monotonic() + 10
    with selectors.DefaultSelector() as selector:
        selector.register(pipe, selectors.EVENT_READ)
        data = b""
        while len(data) < 6:
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not selector.select(remaining):
                raise ValueError("server timed out announcing a port")
            ch = os.read(pipe.fileno(), 1)
            if ch == b"\n" and data:
                return _port(int(data))
            if not ch.isdigit():
                break
            data += ch
    raise ValueError("server must print its loopback port followed by a newline")


def _server(spec, cwd, binary):
    # Only the exact child we started is stopped. Externally supplied servers
    # use --port and are never managed by the replay process.
    with subprocess.Popen(
        [str(binary)],
        cwd=cwd,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    ) as child:
        try:
            port = _read_port(child.stdout)
            if port == spec["port"]:
                raise ValueError("server reused the original port")
            return observe(spec, cwd, port=port)
        finally:
            if child.poll() is None:
                child.terminate()
                try:
                    child.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait()


def check(dest, *, package=None, binary=None, port=None, gate=False):
    if not (dest / "app.json").is_file():
        raise ValueError("record the app first")

    def run():
        return _compare(dest, package, binary, port, gate)

    return unit.publish(dest / "app-gate.json", run) if gate else run()


def _package_inputs(package):
    files = {}
    for path in sorted(package.iterdir()):
        if path.name == ".blood" or not (
            path.name.endswith(".blood") or path.name == "package.lock"
        ):
            continue
        if path.is_symlink() or not path.is_file():
            raise ValueError("expected regular Blood package inputs")
        files[path.name] = path.read_bytes()
    return files


def _compare(dest, package, binary, port, gate):
    raw = (dest / "app.json").read_bytes()
    meta = json.loads(raw)
    if not isinstance(meta, dict) or meta.get("schema") != 1:
        raise ValueError("invalid app recording")
    manifest = (dest / meta["manifest"]).resolve(strict=True)
    data = manifest.read_bytes()
    if unit.digest(data) != meta["sha256"]:
        raise ValueError("app manifest changed; make a new recording")
    spec = json.loads(data)
    validate(spec)
    if sum(x is not None for x in (package, binary, port)) != 1 or (
        spec["kind"] != "http" and port is not None
    ):
        raise ValueError("select --package, --binary or an HTTP --port")
    if port is not None and _port(port) == spec["port"]:
        raise ValueError("target port must differ from the recorded original")
    expected = meta["expected"]
    if (
        not isinstance(expected, list)
        or len(expected) != len(spec["cases"])
        or not all(isinstance(c, dict) for c in expected)
    ):
        raise ValueError("invalid app observations")
    report = {
        "schema": 1,
        "kind": spec["kind"],
        "recording_sha256": unit.digest(raw),
        "original_rechecked": gate,
    }
    if gate and expected != observe(spec, manifest.parent):
        raise ValueError("original app no longer matches its recording")
    with tempfile.TemporaryDirectory(prefix="blood-app-") as tmp:
        build = Path(tmp)
        if package:
            files = _package_inputs(package)
            for name, content in files.items():
                (build / name).write_bytes(content)
            report["sources"] = {
                name: unit.digest(content) for name, content in files.items()
            }
            if not (build / "package.blood").is_file():
                raise ValueError("expected a self-contained Blood package")
            report["compiler"] = native.run(["blood", "--version"], build, 10).strip()
            native.run(["blood", "check"], build, 120)
            native.run(["blood", "lint"], build, 120)
            native.run(["blood", "build", "-o", "runner"], build, 120)
            binary = build / "runner"
        if binary:
            binary = binary.resolve(strict=True)
            image = binary.read_bytes()
            report["binary_sha256"] = unit.digest(image)
            if spec["kind"] == "http":
                actual = _server(spec, manifest.parent, binary)
            else:
                actual = observe(spec, manifest.parent, command=[str(binary)])
            if binary.read_bytes() != image:
                raise ValueError("app binary changed during replay")
        else:
            actual = observe(spec, manifest.parent, port=port)
        if manifest.read_bytes() != data or (dest / "app.json").read_bytes() != raw:
            raise ValueError("app inputs changed during replay")
        if package and files != _package_inputs(package):
            raise ValueError("app package changed during replay")
        mismatch = _first(expected, actual)
        report.update(
            status="FAIL" if mismatch else "PASS",
            total=len(expected),
            matched=sum(a == b for a, b in zip(expected, actual, strict=True)),
        )
        if mismatch:
            report["first_mismatch"] = mismatch
        if gate and package and not mismatch:
            runtime = dest / ".blood"
            runtime.mkdir(mode=0o700, exist_ok=True)
            unit.write(runtime / "app", image, executable=True)
    return report
