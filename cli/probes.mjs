import { randomBytes } from "node:crypto";
import {
  limits,
  minimum,
  maximum,
  inputs,
  mapElement,
  mapSamples,
} from "./contract.mjs";
import { ensure } from "./system.mjs";

export function integer(text, name, lo, hi) {
  const n = Number(text);
  ensure(
    /^-?(0|[1-9]\d*)$/.test(String(text)) &&
      Number.isSafeInteger(n) &&
      !Object.is(n, -0) &&
      n >= lo &&
      n <= hi,
    name + " must be an integer in [" + lo + ", " + hi + "]",
  );
  return n;
}

export function settings({
  count = 50,
  seed = randomBytes(4).readUInt32LE(),
} = {}) {
  return {
    count: integer(count, "--count", 1, 1000),
    seed: integer(seed, "--seed", minimum, 2 ** 32 - 1),
  };
}

export function rangeFlag(value) {
  if (value == null) return null;
  const bounds = value
    .split("..")
    .map((n) => integer(n, "integer bound", minimum, maximum));
  return limits(bounds);
}

function random(seed) {
  let state = seed >>> 0;
  return (n) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

function shuffled(values, rnd) {
  const order = Array.from(values);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function domainSize(types, range) {
  if (types.some((t) => t !== "bool" && t !== "i64")) return null;
  const [lo, hi] = limits(range, types);
  let size = 1;
  for (const t of types) {
    size *= t === "bool" ? 2 : hi - lo + 1;
    if (!Number.isSafeInteger(size)) return null;
  }
  return size;
}

const chars = Array.from("0123456789abcxyzTU_!?$\n <>&'\"\\\t中é🙂");
const edges = [
  "",
  "0",
  "9",
  "42",
  " ",
  "a",
  "A",
  "é",
  "猫",
  "🙂",
  "a🙂",
  "e\u0301",
  '"\\\n',
  "$",
];

export function lengthEdges(n) {
  if (!Number.isInteger(n) || n < 0 || n > 1024) return [];
  const out = new Set();
  for (const m of [n, n - 1, n + 1]) {
    if (m < 0) continue;
    for (const ch of ["a", "é", "🙂"]) out.add(ch.repeat(m));
    out.add("🙂".repeat(Math.floor(m / 2)) + "a".repeat(m % 2));
    for (const ch of ["🙂", "猫", "é"]) {
      const width = Buffer.byteLength(ch);
      out.add(ch.repeat(Math.floor(m / width)) + "a".repeat(m % width));
    }
    out.add("e\u0301".repeat(Math.floor(m / 2)) + "a".repeat(m % 2));
  }
  return [...out];
}

function mapItem(elem, rnd, lo, hi) {
  if (elem === "bool") return Boolean(rnd(2));
  if (elem === "i64") return rnd(hi - lo + 1) + lo;
  if (elem === "f64") return (rnd(2001) - 1000) / 4;
  return chars[rnd(chars.length)];
}

function* nearbyMaps(value, elem, rnd, lo, hi, d) {
  const keys = Object.keys(value);
  if (keys.length) {
    const key = keys[(d - 1) % keys.length];
    const { [key]: old, ...rest } = value;
    let next;
    if (elem === "bool") next = !old;
    else if (elem === "str") next = old + chars[rnd(chars.length)];
    else if (elem === "i64")
      next = old + d <= hi ? old + d : Math.max(lo, old - d);
    else next = old + d * 0.5 === old ? old / 2 : old + d * 0.5;
    yield { ...value, [key]: next };
    yield rest;
  }
  let added = "k" + d;
  while (Object.hasOwn(value, added)) added += "_";
  yield { ...value, [added]: mapItem(elem, rnd, lo, hi) };
}

function* nearby(rows, types, hints, rnd, lo, hi, count) {
  // Hints stay on one argument so another input cannot hide a boundary.
  for (const [j, value] of hints) {
    const changes =
      typeof value === "number" && types[j] === "i64"
        ? [value, value - 1, value + 1].filter((v) => lo <= v && v <= hi)
        : typeof value === "string" && types[j] === "str"
          ? [value]
          : [];
    for (const v of changes)
      for (const row of rows.slice(0, 16)) yield row.with(j, v);
  }
  const order = shuffled(rows, rnd);
  const maxDistance =
    types.includes("str") || types.some(mapElement)
      ? count * 4 + 1
      : Math.min(count * 4 + 1, Math.max(1, hi - lo));
  let columns = types.map((_, i) => i);
  for (let d = 1; d <= maxDistance && columns.length; d++) {
    for (const row of order) {
      for (const j of shuffled(columns, rnd)) {
        const value = row[j];
        if (types[j] === "bool") {
          yield row.with(j, !value);
        } else if (types[j] === "i64") {
          if (value - d >= lo) yield row.with(j, value - d);
          if (value + d <= hi) yield row.with(j, value + d);
        } else if (types[j] === "f64") {
          yield row.with(j, value + d * 0.5);
          yield row.with(j, value - d * 0.5);
        } else if (types[j].startsWith("Map<")) {
          const elem = mapElement(types[j]);
          for (const change of nearbyMaps(value, elem, rnd, lo, hi, d))
            yield row.with(j, change);
        } else if (types[j].startsWith("Vec<")) {
          const elem = types[j].slice(4, -1);
          const item =
            elem === "bool"
              ? Boolean(rnd(2))
              : elem === "i64"
                ? rnd(Math.min(100, hi - lo + 1)) + lo
                : chars[rnd(chars.length)];
          yield row.with(j, [...value, item]);
          if (value.length) yield row.with(j, value.slice(0, -1));
        } else {
          const text = Array.from(value);
          const pos = rnd(text.length + 1);
          const ch = chars[rnd(chars.length)];
          yield row.with(j, text.toSpliced(pos, 0, ch).join(""));
          if (pos < text.length) {
            yield row.with(j, text.toSpliced(pos, 1).join(""));
            yield row.with(j, text.with(pos, ch).join(""));
          }
        }
      }
    }
    columns = columns.filter((i) => types[i] !== "bool");
  }
}

// Try one joint boundary without enumerating pairs or changing nearby calls.
function* pairedZero(rows, types) {
  const columns = types.flatMap((t, i) => (t === "i64" ? [i] : []));
  if (columns.length < 2) return;
  for (const row of rows) {
    const seen = new Map();
    for (const j of columns) {
      const value = row[j];
      if (value === 0) continue;
      if (seen.has(value)) {
        yield row.with(seen.get(value), 0).with(j, 0);
        return;
      }
      seen.set(value, j);
    }
  }
}

function* fresh(rows, types, rnd, lo, hi, count, size) {
  if (size !== null && size <= 10000) {
    for (let k of shuffled(
      Array.from({ length: size }, (_, i) => i),
      rnd,
    )) {
      yield types.map((t) => {
        const width = t === "bool" ? 2 : hi - lo + 1;
        const value = k % width;
        k = Math.floor(k / width);
        return t === "bool" ? Boolean(value) : value + lo;
      });
    }
    return;
  }
  const integers = Array.from(
    new Set(
      [lo, hi, -1, 0, 1, 9, 10, -10, 100, 1000].filter(
        (x) => x >= lo && x <= hi,
      ),
    ),
  );
  const pools = types.map((t) => {
    const elem = mapElement(t);
    if (elem) {
      const maps = mapSamples(elem, lo, hi);
      if (elem === "f64")
        maps.push(
          { low: -Number.MAX_VALUE, high: Number.MAX_VALUE },
          { tiny: Number.MIN_VALUE, fraction: 0.5 },
        );
      return shuffled(maps, rnd);
    }
    return shuffled(
      t === "i64"
        ? integers
        : t === "bool"
          ? [false, true]
          : t === "f64"
            ? [0, 0.5, -0.5, 1, -1, 1.5, 2.25, 100.5]
            : t === "Vec<i64>"
              ? [[], [0], [1, -1], [1, 2, 3]]
              : t === "Vec<str>"
                ? [[], [""], ["a"], ["a", "🙂"]]
                : t === "Vec<bool>"
                  ? [[], [false], [true, false]]
                  : edges,
      rnd,
    );
  });
  const edgeCount = pools.reduce((max, pool) => Math.max(max, pool.length), 0);
  for (let n = 0; n < 24 + count * 4; n++) {
    if (n === edgeCount && lo <= 0 && hi >= 0) yield* pairedZero(rows, types);
    yield types.map((t, j) => {
      if (n < pools[j].length) return pools[j][n];
      if (t === "bool") return Boolean(rnd(2));
      if (t === "i64") return rnd(hi - lo + 1) + lo;
      if (t === "f64") return (rnd(2001) - 1000) / 4;
      const elem = mapElement(t);
      if (elem)
        return Object.fromEntries(
          Array.from({ length: 1 + rnd(4) }, (_, i) => [
            chars[rnd(chars.length)] + n + "_" + i,
            mapItem(elem, rnd, lo, hi),
          ]),
        );
      if (t === "Vec<i64>")
        return Array.from({ length: rnd(6) }, () => rnd(201) - 100);
      if (t === "Vec<bool>")
        return Array.from({ length: rnd(6) }, () => Boolean(rnd(2)));
      if (t === "Vec<str>")
        return Array.from({ length: rnd(5) }, () => chars[rnd(chars.length)]);
      return Array.from(
        { length: 1 + rnd(24) },
        () => chars[rnd(chars.length)],
      ).join("");
    });
  }
}

export function probes(
  rows,
  options,
  hints = [],
  range = null,
  excluded = [],
  contract = null,
) {
  const { seed, count } = settings(options);
  const types = inputs(rows, contract, range);
  const [lo, hi] = limits(range, types);
  const size = domainSize(types, range);
  const rnd = random(seed);
  const seen = new Set(rows.map((r) => JSON.stringify(r)));
  if (excluded.length) {
    inputs(excluded, { types }, range);
    for (const row of excluded) seen.add(JSON.stringify(row));
  }
  // Widen the search when the previous gate already used nearby values.
  const search = Math.max(count, Math.min(1000, excluded.length));
  function take(candidates) {
    const group = [];
    for (const row of candidates) {
      const id = JSON.stringify(row);
      if (seen.has(id)) continue;
      seen.add(id);
      group.push(row);
      if (group.length === count) break;
    }
    return group;
  }
  const near = take(nearby(rows, types, hints, rnd, lo, hi, search));
  const generated = take(fresh(rows, types, rnd, lo, hi, search, size));
  ensure(
    near.length + generated.length > 0 || seen.size === size,
    "could not generate held-out inputs",
  );
  const calls = [...rows, ...generated, ...near];
  const groups = {
    recorded: rows.length,
    fresh: generated.length,
    near: near.length,
  };
  return {
    calls,
    groups,
    domain_size: size,
    distinct: seen.size,
    seed,
    requested_per_group: count,
  };
}
