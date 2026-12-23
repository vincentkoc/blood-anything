import importlib.util
import inspect
import json
import sys
from pathlib import Path

source, name, cases, token = json.load(sys.stdin.buffer)
path = Path(source)
base = path.parent
parts = [] if path.name == "__init__.py" else [path.stem]
while (base / "__init__.py").is_file() and base != base.parent:
    parts.insert(0, base.name)
    base = base.parent
sys.path[:0] = [str(base), str(path.parent)]
spec = importlib.util.spec_from_file_location(".".join(parts), path)
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
fn = vars(module)[name]
params = inspect.signature(fn).parameters.values()
if not inspect.isfunction(fn) or any(
    p.kind not in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD) for p in params
):
    raise ValueError("expected a fixed positional function")
if any(len(args) != len(params) for args in cases):
    raise ValueError("wrong arity")
results = []
for args in cases:
    value = fn(*args)
    if (
        type(value) not in (bool, str, int)
        or type(value) is int
        and not -(2**31) <= value < 2**31
    ):
        raise ValueError("expected a portable scalar result")
    results.append(value)
sys.stdout.buffer.write(
    token.encode()
    + json.dumps(results, ensure_ascii=False, separators=(",", ":")).encode()
    + token.encode()
)
