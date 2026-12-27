import assert from "node:assert/strict";
import { test } from "node:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { inspectFile } from "../../cli/plan.mjs";
import { convert } from "../../cli/convert.mjs";

test("Bash planning discovers pure functions as automatic and piped functions as manual", async (t) => {
  const { base, src } = project(
    t,
    `#!/usr/bin/env bash
touch "${join("/tmp", "never-run-blood-bash-marker")}"
shipping() {
  if [ "$2" = "true" ] || [ "$1" -ge 5000 ]; then
    echo 0
  else
    echo 795
  fi
}
piped() {
  echo "$1" | cat
}
`,
    "shipping.sh",
  );
  const untyped = await inspectFile(src, "shipping");
  assert.equal(untyped.language, "bash");
  assert.equal(untyped.arity, 2);
  assert.equal(untyped.decision, "needs_types");
  const typed = await inspectFile(src, "shipping", "i64,bool->i64");
  assert.equal(typed.decision, "automatic");
  assert.match(typed.code, /pub fn port\(/);
  const manual = await inspectFile(src, "piped", "str->str");
  assert.equal(manual.decision, "manual");
  assert.match(manual.reason, /Bash/);
});

test("Bash integer, bool exit-code, and Unicode string ports verify against Blood", async (t) => {
  const { base, src, dir } = project(
    t,
    `shipping() {
  if [ "$2" = "true" ] || [ "$1" -ge 5000 ]; then
    echo 0
  else
    echo 795
  fi
}
is_vip() {
  [[ "$1" == VIP* ]]
}
greet() {
  printf 'hi %s' "$1"
}
`,
    "rules.sh",
  );
  const shipCases = join(base, "ship.json");
  const shipPort = join(base, "ship.blood");
  writeFileSync(
    shipCases,
    JSON.stringify([
      [4999, false],
      [5000, false],
      [0, true],
    ]),
  );
  writeFileSync(
    shipPort,
    "pub fn port(a0: i64, a1: bool) -> i64 { return if a1 || a0 >= 5000 { 0 } else { 795 } }\n",
  );
  const shipRes = await convert([src, "shipping", dir], {
    types: "i64,bool->i64",
    cases: shipCases,
    port: shipPort,
    seed: 5,
    count: 6,
  });
  assert.equal(shipRes.status, "PASS", JSON.stringify(shipRes));

  const vipCases = join(base, "vip.json");
  const vipPort = join(base, "vip.blood");
  writeFileSync(vipCases, JSON.stringify([["VIP-1"], ["guest"], [""]]));
  writeFileSync(
    vipPort,
    'pub fn port(a0: str) -> bool { return a0.starts_with("VIP") }\n',
  );
  const vipRes = await convert([src, "is_vip", join(base, "vip-dir")], {
    types: "str->bool",
    cases: vipCases,
    port: vipPort,
    seed: 7,
    count: 4,
  });
  assert.equal(vipRes.status, "PASS", JSON.stringify(vipRes));

  const greetCases = join(base, "greet.json");
  const greetPort = join(base, "greet.blood");
  writeFileSync(greetCases, JSON.stringify([["Ada"], ["🙂"], [""]]));
  writeFileSync(
    greetPort,
    'pub fn port(a0: str) -> str { return std.text.join(["hi ", a0.clone()], "") }\n',
  );
  const greetRes = await convert([src, "greet", join(base, "greet-dir")], {
    types: "str->str",
    cases: greetCases,
    port: greetPort,
    seed: 9,
    count: 4,
  });
  assert.equal(greetRes.status, "PASS", JSON.stringify(greetRes));
});
