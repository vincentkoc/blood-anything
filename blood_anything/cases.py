"""Validate example calls and generate disjoint, reproducible probes."""

import json
from pathlib import Path
from random import Random
from string import ascii_letters, digits, punctuation

_MIN, _MAX = -(2**31), 2**31 - 1
_TYPES = {bool: "bool", int: "i64", str: "str"}
_EDGES = {
    "bool": (False, True),
    "i64": (_MIN, _MAX, -1, 0, 1, 9, 10, -10),
    "str": ("", "0", "9", "-1", "42", " ", "!", "é", "猫", "🙂", "a", "A"),
}
_CHARS = ascii_letters + digits + punctuation + " \n\té猫🙂"


def types_of(cases: list[list]) -> list[str]:
    """Validate the entire example matrix and return its Blood argument types."""
    if not isinstance(cases, list) or not cases:
        raise ValueError("expected a nonempty array of argument arrays")
    types = []
    for i, row in enumerate(cases):
        if not isinstance(row, list) or not row:
            raise ValueError(f"case {i}: expected a nonempty argument array")
        if types and len(row) != len(types):
            raise ValueError(f"case {i}: expected {len(types)} arguments")
        for j, value in enumerate(row):
            # Exact types matter: Python booleans are also instances of int.
            kind = _TYPES.get(type(value))
            where = f"case {i}, argument {j}"
            if kind is None:
                raise ValueError(f"{where}: expected a boolean, integer or string")
            if kind == "i64" and not _MIN <= value <= _MAX:
                raise ValueError(f"{where}: integer outside signed 32-bit range")
            if kind == "str":
                if "\0" in value:
                    raise ValueError(f"{where}: NUL in string")
                value.encode("utf-8")  # Reject lone JSON surrogates.
            if i == 0:
                types.append(kind)
            elif types[j] != kind:
                raise ValueError(f"{where}: expected {types[j]}")
    return types


def load(path: Path) -> list[list]:
    """Read a UTF-8 JSON array of argument arrays."""
    try:
        cases = json.loads(path.read_text(encoding="utf-8"))
    except RecursionError as exc:
        raise ValueError("case data is nested too deeply") from exc
    types_of(cases)
    return cases


def _fresh(types, count, rng):
    if all(kind == "bool" for kind in types):
        # An odd step visits every bit pattern exactly once, without a big list.
        size = 1 << len(types)
        start = rng.randrange(size)
        step = rng.randrange(1, size, 2)
        for i in range(size):
            bits = (start + step * i) % size
            yield [bool(bits & (1 << j)) for j in range(len(types))]
        return

    pools = [rng.sample(_EDGES[t], len(_EDGES[t])) for t in types]
    for i in range(16 + count * 3):
        row = []
        for kind, pool in zip(types, pools):
            if i < len(pool):
                row.append(pool[i])
            elif kind == "bool":
                row.append(rng.choice(pool))
            elif kind == "i64":
                row.append(rng.randint(_MIN, _MAX))
            else:
                row.append("".join(rng.choices(_CHARS, k=rng.randint(1, 24))))
        yield row


def _near(cases, types, count, rng):
    rows = rng.sample(cases, len(cases))
    columns = list(range(len(types)))
    for distance in range(1, 8 * count + 2):
        rng.shuffle(columns)
        for row in rows:
            for j in columns:
                value = row[j]
                if types[j] == "bool":
                    changes = [not value]
                elif types[j] == "i64":
                    changes = [
                        n
                        for n in (value - distance, value + distance)
                        if _MIN <= n <= _MAX
                    ]
                else:
                    pos = rng.randrange(len(value) + 1)
                    ch = rng.choice(_CHARS)
                    changes = [value[:pos] + ch + value[pos:]]
                    if pos < len(value):
                        changes.extend(
                            (
                                value[:pos] + value[pos + 1 :],
                                value[:pos] + ch + value[pos + 1 :],
                            )
                        )
                for change in changes:
                    candidate = row.copy()
                    candidate[j] = change
                    yield candidate
        # Boolean flips are exhausted after one pass.
        columns = [j for j in columns if types[j] != "bool"]
        if not columns:
            break


def generate(cases: list[list], count: int, seed: int) -> tuple[list[list], list[list]]:
    """Return up to count fresh calls and count single-argument mutations."""
    types = types_of(cases)
    if type(count) is not int or count < 0 or type(seed) is not int:
        raise ValueError("expected a nonnegative integer count and an integer seed")
    if count == 0:
        return [], []
    rng = Random(seed)
    seen = {tuple(row) for row in cases}

    def take(candidates):
        result = []
        for row in candidates:
            key = tuple(row)
            if key not in seen:
                seen.add(key)
                result.append(row)
                if len(result) == count:
                    break
        return result

    # Reserve scarce one-step neighbours before sampling the wider domain.
    near = take(_near(cases, types, count, rng))
    return take(_fresh(types, count, rng)), near
