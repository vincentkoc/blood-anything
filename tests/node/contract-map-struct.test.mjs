import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import {
  inputs,
  matchesType,
  maximum,
  minimum,
  results,
  samples,
  signature,
  typeName,
} from "../../cli/contract.mjs";
import { convert } from "../../cli/convert.mjs";
import { bindingFiles } from "../../cli/deliver.mjs";
import { compilePort, replay } from "../../cli/native.mjs";
import { observe } from "../../cli/observe.mjs";
import { probes } from "../../cli/probes.mjs";
import { save, scratchAsync } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

const maps = [
  [
    "Map<str, i64>",
    ["dict[str, int]", "map[string]int", "Record<string, number>"],
    { 猫: minimum, max: maximum, "": 0 },
  ],
  [
    "Map<str, str>",
    ["dict[str, str]", "map[string]string", "Record<string, string>"],
    { 猫: "🙂", 'a"\n': "e\u0301\n", "": "" },
  ],
  [
    "Map<str, bool>",
    ["dict[str, bool]", "map[string]bool", "Record<string, boolean>"],
    { 猫: true, a: false },
  ],
  [
    "Map<str, f64>",
    ["dict[str, float]", "map[string]float64"],
    { 猫: -1.25, a: 0, tiny: Number.MIN_VALUE, large: Number.MAX_VALUE },
  ],
];

test("map aliases and embedded commas preserve parameter boundaries", () => {
  for (const [type, aliases, value] of maps) {
    for (const alias of [type, ...aliases]) {
      assert.equal(typeName(alias), type);
      assert.deepEqual(
        signature({ params: [{ type: alias }], result: alias }),
        { types: [type], result: type },
      );
    }
    assert.deepEqual(inputs([[{}], [value]]), [type]);
    assert.equal(results([value, {}], 2), type);
    assert.deepEqual(inputs(samples({ types: [type] }), { types: [type] }), [
      type,
    ]);
  }
  assert.deepEqual(
    signature(
      { params: [{}, {}, {}] },
      "dict[str,int],bool,Record<string, string>->Map<str,bool>",
    ),
    {
      types: ["Map<str, i64>", "bool", "Map<str, str>"],
      result: "Map<str, bool>",
    },
  );
  for (const invalid of [
    "Map<i64, str>",
    "Map<str, Vec<i64>>",
    "dict[str, object]",
  ])
    assert.throws(() => typeName(invalid));
});

const invalidMaps = [
  null,
  [],
  new Map(),
  new Date(),
  Object.create({ inherited: 1 }),
  { __proto__: { inherited: 1 } },
  JSON.parse('{"__proto__":1}'),
  { "a\0b": 1 },
  { "\ud800": 1 },
  { [Symbol("key")]: 1 },
  new Proxy({ x: 1 }, {}),
  Object.defineProperty({}, "hidden", { value: 1 }),
  {
    get x() {
      throw new Error("must not invoke a getter");
    },
  },
  { x: 1, y: true },
  { x: null },
  { x: {} },
  { x: [1] },
  { x: -0 },
  { x: NaN },
  { x: Infinity },
];

test("map inputs and results require own enumerable data properties and exact scalar types", () => {
  for (const [type] of maps) {
    for (const bad of invalidMaps) {
      assert.equal(matchesType(bad, type), false);
      assert.throws(() => inputs([[bad]], { types: [type] }));
      assert.throws(() => results([bad], 1, type));
    }
  }
  const type = "Map<str, i64>";
  for (const x of [minimum - 1, maximum + 1, 1.25, true, "1"])
    assert.equal(matchesType({ x }, type), false);
  assert.ok(
    matchesType(
      Object.assign(Object.create(null), { constructor: 1, ok: 2 }),
      type,
    ),
  );
  assert.throws(
    () => inputs([[{ x: 3 }]], { types: [type] }, [-2, 2]),
    /outside/,
  );
  assert.equal(matchesType({ x: "a\0b" }, "Map<str, str>"), false);
  assert.equal(matchesType({ x: "a\0b" }, "Map<str, str>", false), true);
});

test("fresh map probes hit boundaries and nearby probes change, delete and add keys", () => {
  for (const [type, , value] of maps) {
    const shape = { types: [type] };
    const row = { source: value.猫, other: value.猫 };
    const generate = () =>
      probes([[row]], { seed: 19, count: 12 }, [], null, [], shape);
    const plan = generate();
    assert.deepEqual(plan, generate());
    assert.deepEqual(plan.groups, { recorded: 1, fresh: 12, near: 12 });
    assert.deepEqual(inputs(plan.calls, shape), shape.types);
    const fresh = plan.calls.slice(1, 13).flat();
    const near = plan.calls.slice(13).flat();
    assert.ok(fresh.some((v) => Object.keys(v).length === 0));
    assert.ok(fresh.some((v) => Object.keys(v).length === 1));
    assert.ok(
      fresh.some((v) => Object.keys(v).length > 1 && Object.hasOwn(v, "猫")),
    );
    const values = fresh.flatMap(Object.values);
    if (type === "Map<str, i64>")
      assert.ok(values.includes(minimum) && values.includes(maximum));
    if (type === "Map<str, str>") assert.ok(values.includes("🙂"));
    if (type === "Map<str, f64>")
      assert.ok(
        values.includes(Number.MAX_VALUE) && values.includes(Number.MIN_VALUE),
      );
    assert.ok(
      near.some(
        (v) =>
          Object.hasOwn(v, "source") &&
          v.source !== row.source &&
          v.other === row.other,
      ),
    );
    assert.ok(
      near.some((v) => !Object.hasOwn(v, "source") && v.other === row.other),
    );
    assert.ok(
      near.some(
        (v) =>
          Object.keys(v).length === 3 &&
          v.source === row.source &&
          v.other === row.other,
      ),
    );
  }
});

test("restricted integer maps keep every sample and probe in range", () => {
  const shape = { types: ["Map<str, i64>"] };
  const range = [5, 7];
  const rows = samples(shape, range);
  const plan = probes(rows, { seed: 42, count: 10 }, [], range, [], shape);
  assert.deepEqual(inputs(plan.calls, shape, range), shape.types);
});

test("Node observes map results before JSON can hide invalid entries", (t) => {
  const { src } = project(
    t,
    `
export function identity(x) { return x; }
export function negative(x) { return {key:-0}; }
export function missing(x) { return {key:undefined}; }
export function noisy(x) { console.log("oops"); return x; }
`,
    "map.mjs",
  );
  for (const [result, , value] of maps) {
    const shape = { types: [result], result };
    assert.deepEqual(observe(src, "identity", [[{}], [value]], shape), [
      {},
      value,
    ]);
  }
  const shape = { types: ["Map<str, f64>"], result: "Map<str, f64>" };
  for (const fn of ["negative", "missing"])
    assert.throws(() => observe(src, fn, [[{}]], shape), /result type differs/);
  assert.throws(
    () => observe(src, "noisy", [[{}]], shape),
    /observation output/,
  );
});

for (const [result, , value] of maps) {
  test(
    "native replay and persistent binding round-trip " + result,
    async () => {
      await scratchAsync(async (dir) => {
        const target = {
          types: [result],
          result,
          code: `pub fn port(x: ${result}) -> ${result} { x.clone() }`,
          tests: null,
        };
        const built = compilePort(dir, target, false);
        const rows = [[{}], [value], [{ single: value.猫 }]];
        assert.deepEqual(replay(built.path, rows, result), rows.flat());

        const contract = {
          schema: 1,
          inputs: target.types,
          result,
          binary_sha256: built.binary_sha256,
        };
        save(join(dir, "contract.json"), contract);
        for (const [name, data] of Object.entries(bindingFiles(contract)))
          writeFileSync(join(dir, name), data);
        const api = await import(pathToFileURL(join(dir, "index.mjs")));
        assert.deepEqual(api.batch(rows), rows.flat());
        for (const bad of invalidMaps)
          assert.throws(() => api.port(bad), TypeError);
        const session = api.openSession();
        try {
          assert.deepEqual(await session.call(value), value);
          await assert.rejects(session.call({ bad: -0 }), TypeError);
          assert.deepEqual(await session.batch(rows), rows.flat());
          if (result === "Map<str, str>") {
            const large = { text: "🚲".repeat(20000) };
            assert.deepEqual(await session.batch([[large], [value]]), [
              large,
              value,
            ]);
          }
          assert.deepEqual(await session.call({}), {});
        } finally {
          await session.close();
        }
        // Use the same runner with a deliberately incompatible output contract.
        save(join(dir, "contract.json"), {
          ...contract,
          result:
            result === "Map<str, str>" ? "Map<str, bool>" : "Map<str, str>",
        });
        const wrong = await import(
          pathToFileURL(join(dir, "index.mjs")).href + "?wrong"
        );
        assert.throws(() => wrong.port(value), TypeError);
      });
    },
  );
}

test("typed record port passes the differential gate with generated map probes", async (t) => {
  const { base, dir, src } = project(
    t,
    "export function identity(x: Record<string, number>): Record<string, number> { return x; }",
    "map.mts",
  );
  const port = join(base, "port.blood");
  writeFileSync(
    port,
    "pub fn port(a0: Map<str, i64>) -> Map<str, i64> { a0.clone() }\n",
  );
  const result = await convert([src, "identity", dir], {
    port,
    seed: 42,
    count: 6,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
});

test("explicit float map signature passes the gate with generated starter cases", async (t) => {
  const { base, dir, src } = project(
    t,
    "export function identity(x) { return x; }",
    "map.mjs",
  );
  const port = join(base, "port.blood");
  writeFileSync(
    port,
    "pub fn port(a0: Map<str, f64>) -> Map<str, f64> { a0.clone() }\n",
  );
  const result = await convert([src, "identity", dir], {
    types: "Map<str, f64>->Map<str, f64>",
    port,
    seed: 42,
    count: 6,
  });
  assert.equal(result.status, "PASS", JSON.stringify(result));
});
