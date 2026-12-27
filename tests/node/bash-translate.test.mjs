import assert from "node:assert/strict";
import { test } from "node:test";
import { bashDriver } from "../../cli/bash/driver.mjs";
import { translateBash } from "../../cli/bash/translate.mjs";
import { compilePort, replay } from "../../cli/native.mjs";
import { parseFile, parseText, select } from "../../cli/syntax.mjs";
import { project } from "./fixture.mjs";

async function compare(t, source, types, result, cases) {
  const { base, src } = project(t, source, "rules.sh");
  const shape = { types, result };
  const code = await parseFile(src, (parsed) => {
    const fn = select(parsed, "rule");
    const code = translateBash(parsed, fn, shape);
    assert.deepEqual(translateBash(parsed, fn, shape, { details: true }), {
      code,
      type: result,
    });
    return code;
  });
  const rows = cases.map(([row]) => row);
  const expected = cases.map(([, value]) => value);
  const observed = bashDriver(src, "rule", shape)(rows);
  assert.deepEqual(observed, expected);
  const built = compilePort(base, { ...shape, code, tests: null }, false);
  assert.deepEqual(replay(built.path, rows, result), observed, code);
  return code;
}

test("integer arithmetic and branches preserve Bash division and remainder", async (t) => {
  await compare(
    t,
    `rule() {
  local n="\${1}" offset=$2
  local x=$(( n * 2 + offset ))
  if [ "$x" -lt 0 ]; then
    echo $(( x / 3 - x % 3 ))
  elif [[ x -eq 0 || x -gt 20 ]]; then
    printf '%s' "7"
  else
    echo "$(( ($1 + \${2}) * 2 ))"
  fi
}
`,
    ["i64", "i64"],
    "i64",
    [
      [[-6, 1], -1],
      [[0, 0], 7],
      [[12, 2], 7],
      [[3, 4], 14],
    ],
  );
});

test("Bash status 0 and 1 map to booleans with short-circuit conditions", async (t) => {
  await compare(
    t,
    `rule() {
  local flag=true
  if [ "$3" = "$flag" ] || ! [ -z "$1" ] && [ "$2" -ge -1 ]; then
    if [[ -n "$1" && ( "$1" != skip || "$2" -ne 0 ) ]]; then
      return 0
    fi
  fi
  return 1
}
`,
    ["str", "i64", "bool"],
    "bool",
    [
      [["", 0, true], false],
      [["skip", 0, false], false],
      [["skip", -1, false], true],
      [["ok", -2, true], false],
      [["a b", 3, false], true],
    ],
  );
});

test("length counts Unicode code points in a UTF-8 Bash locale", async (t) => {
  const code = await compare(
    t,
    `rule() {
  local s="$1"
  local length="\${#s}"
  echo $(( length + \${#s} ))
}
`,
    ["str"],
    "i64",
    [
      [[""], 0],
      [["é"], 2],
      [["e\u0301"], 4],
      [["猫🙂"], 4],
      [["👩‍💻"], 6],
    ],
  );
  assert.equal(code.match(/priv fn code_points/g)?.length, 1);
});

test("printf preserves exact strings and echo preserves Bash option and newline behavior", async (t) => {
  await compare(
    t,
    `rule() {
  local name="$1"
  local copy="$name"
  if [[ "$copy" == x ]]; then
    copy="$copy$copy"
    printf '%s' "$copy" 123
  elif [[ ! "$copy" == "" ]]; then
    printf '%s' "hi, \${copy}!"
  fi
  echo "$2"
}
`,
    ["str", "str"],
    "str",
    [
      [["猫 🙂", "!"], "hi, 猫 🙂!!\n"],
      [["", ""], "\n"],
      [["$x*", "-n"], "hi, $x*!"],
      [["a\nb", "-e"], "hi, a\nb!\n"],
      [["", "-neat"], "-neat\n"],
      [["x", "ok"], "xx123ok\n"],
    ],
  );
});

test("while updates integer and string locals without cloning on each iteration", async (t) => {
  const code = await compare(
    t,
    `rule() {
  local left=$1 text="" n=1
  while [ "$left" -ge 1 ]; do
    text="\${text}$2"
    text+='!'
    n=$(( n * 2 ))
    left=$(( left - 1 ))
  done
  printf '%s' "$text" "$n"
}
`,
    ["i64", "str"],
    "str",
    [
      [[0, "x"], "1"],
      [[3, "🦊"], "🦊!🦊!🦊!8"],
      [[2, " "], " ! !4"],
    ],
  );
  assert.match(code, /\.push\(a1\)/);
  assert.match(code, /\*= 2/);
  assert.match(code, /-= 1/);
});

test("inclusive integer loop accumulates through the upper bound", async (t) => {
  const code = await compare(
    t,
    `rule() {
  local i=1 sum=0
  while [ "$i" -le "$1" ]; do
    sum=$(( sum + i ))
    i=$(( i + 1 ))
  done
  echo "$sum"
}
`,
    ["i64"],
    "i64",
    [
      [[-1], 0],
      [[1], 1],
      [[5], 15],
    ],
  );
  assert.match(code, /\+= 1/);
});

test("unsupported Bash reports the source line without executing the function", async () => {
  for (const [statement, reason] of [
    ["local x=$(date)", /command_substitution/],
    ['echo "`date`"', /command_substitution/],
    ['echo "$1" | cat', /pipeline/],
    ['echo "$1" > out', /redirect/],
    ["echo *.txt", /glob/],
    ['if [[ "$1" == VIP* ]]; then echo ok; fi', /pattern|glob/],
    ['cat "$1"', /command cat/],
    ["local a=(one two)", /array/],
    ['echo "${a[0]}"', /subscript/],
    ['( echo "$1" )', /subshell/],
    ['echo "$1" &', /unsupported/],
    ['printf "%d" "$1"', /printf/],
    ['echo "${1:-fallback}"', /expansion/],
    ["echo $1", /unquoted/],
    ['echo "$HOME"', /unknown/],
    ['local x=abc y="$x"', /unknown/],
    ['echo "$(( 1 << 2 ))"', /arithmetic/],
    ['if [ "$1" = x ]; then echo 1; else date; fi', /command date/],
  ]) {
    await assert.rejects(
      parseText(
        "bash",
        'rule() {\n  local s="$1"\n  ' + statement + "\n}\n",
        (parsed) =>
          translateBash(parsed, select(parsed, "rule"), {
            types: ["str"],
            result: "str",
          }),
      ),
      (error) => {
        assert.match(error.message, /cannot draft at line 3:/, statement);
        assert.match(error.message, reason, statement);
        return true;
      },
    );
  }
});
