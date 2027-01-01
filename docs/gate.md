# Read a verdict

Use `build DIR` to run Blood check, lint and build without executing the original. Use `diff DIR` during editing. It verifies the original against the recording and compares every recorded output with a clean native build.

Only `gate DIR` publishes a runner for callers. It first marks `gate.json` as running. A failed or interrupted recheck makes the previous pass unusable. See [the verifier controls](verifier.md) to calibrate the checker or try extra cases. Keep one writer per workspace. An error during a gate is recorded with the seed when the workspace is writable.

For a restricted function, read the bounds beside the local verdict. The CLI shows them on the first line of `gate` and `diff`. For example, `PASS  3/3 match (3 recorded, 0 fresh, 0 near) [integer inputs -1..1]` may cover every value of one integer argument in that interval. It says nothing about `2`. The bounds apply to every integer input. The same interval appears in `int_range` in the Node CLI’s local JSON for `diff`, `gate`, `challenge`, `fuzz` and `drift`.

## Checks

1. Validate the recording schema, argument matrix, result types, source digest and recorded input digest. Formatting changes to the cases JSON do not change its meaning.
2. Reject unfinished stubs. A lexical screen flags obvious effects and foreign calls. Build a new typed runner in a private temporary directory, running `blood check`, `blood lint` and `blood build`. Tool errors block the check. Lint advice with a successful exit is allowed.
3. When present, copy `port_tests.blood` beside the runner and run `blood test`. Use namespace `replay`. See [the shipping tests](../examples/port_tests.blood).
4. Generate disjoint sets of fresh inputs and mutations of one recorded argument. Direct integer comparisons contribute thresholds and neighbors. Recognized string comparisons add literal, prefix and suffix probes. Length checks add bounded samples that distinguish bytes, code points and UTF-16 units. The Node CLI bundles all parsers. `--count N` requests up to N per group, 1–1,000, default 50. Small domains can run out. Reports include actual counts, distinct inputs and the finite domain size when available.
5. Run the original in a fresh process, check its baseline and return type, then repeat in reverse order with duplicate calls. This catches some order dependence. An exception or unusable answer blocks the entire check.
6. Pass the inputs to the compiled executable on stdin. Require one typed answer per call. Compare exact values, report the first mismatch and account for every comparison group. The Node CLI also repeats the native run in a different order. Evaluate frozen properties on the original and, if those pass, the port.
7. Recheck the source, recording, cases, port, native tests and compiled binary for drift. Publish the passing executable under `.blood/runner` (`.blood/runner.exe` on Windows) and the verdict in `gate.json`.

After sampling the edge values, the fresh group can spend one remaining slot on a pair of zeros. For example, a check that requires two counts to match and be positive can miss a port that accepts two zeros. Starting from `[1, 1, 0, 0]`, changing either count alone leaves them unequal. The sampler tries `[0, 0, 0, 0]` by setting the first repeated nonzero integer and its earlier occurrence in the same row to zero. It skips this step when zero is outside the range or the small domain is already enumerated. Recorded and excluded calls stay out of the fresh group. Include critical inputs in your cases even when the sampler could find them.

`coverage DIR` describes recorded argument and result diversity. `confidence DIR` verifies the latest pass against the current files, calls out missing evidence. `status ROOT` checks one port or all immediate function workspaces. It exits 1 if any need work. Use a fresh gate in CI. A status check does not execute the original again.

## What the Node CLI pins

`bridge.json` identifies the original and the local files resolved through supported imports. `record.json` adds the original runtime, input digest, recorded answers and frozen rules. `baseline.json` binds those two files and remembers the strongest successful probe budget and number of executed native tests. Removing tests or requesting fewer probes cannot renew approval. The default count automatically rises to the saved minimum.

Delivery requires a regular file with execute permission at the approved runner path. The same rule applies to the checked app executable. A matching digest alone cannot compensate for a lost mode bit. Rebuild and gate the candidate again if an executable was lost in transit.

The gate requires a real, uncached native test run whenever `port_tests.blood` is present. The passing `.blood/probes.json` holds the exact private comparison rows and answers. A separate receipt ties the gate to that sequence, the implementation and the executable. A library export compiles its own package consumer and replays the same rows. Exports contain no recording files.

To [check a candidate in another job](contracts.md), use `contract save` to copy a private sample and communicate its digest separately. Replay results cannot authorize a new export.

## Repair a failure

If the original throws or returns an unsupported value on a Node probe, the gate stops and reports the failing input. If the native port traps during comparison, the gate reports the trap and the results up to that input. Remaining inputs are unrun and the port cannot be approved.

Use `shrink DIR` to reduce a return-value mismatch before editing. Use the reported arguments, group and seed. Fix the port, rerun `diff`, rerun the failing seed with the same count, then try a fresh seed. Seed replay assumes the same code, frontend and tools. To replace a baseline, create a new workspace and review the difference. Never bless a mismatch by changing the expected answer.

## Generate native cases with pkg/verify

With Blood 0.0.26, 0.0.28 or 0.0.30, put `// blood-anything: verify` on the **first line** of `port_tests.blood` to use the official test-only package. The gate copies a pinned manifest and lock into the temporary runner and uses `--frozen`. Other ports keep their existing compiler support and need no package cache.

Prepare the cache once with the same Blood installation and user account that will run the gate. From the Blood Anything repository or installed package root, run the command for your compiler. This explicit step needs network access on a fresh machine.

```sh
# Blood 0.0.26
(cd cli/toolchain/verify && blood pkg fetch)

# Blood 0.0.28
(cd cli/toolchain/verify-0.0.28 && blood pkg fetch)

# Blood 0.0.30
(cd cli/toolchain/verify-0.0.30 && blood pkg fetch)
```

For a port that checks whether an opening balance plus a signed change equals the reported balance, test both the exact amount and an error of one cent.

```blood
// blood-anything: verify
namespace replay

test "one cent changes the balance" {
    verify.property(seed: 17, trials: 50) { mut t =>
        let start = t.pick(10000).to_i64()
        let delta = t.pick(2001).to_i64() - 1000
        let expected = start + delta
        port(start, delta, expected) && !port(start, delta, expected + 1)
    }
}
```

Run `blood-anything gate DIR` as usual. A missing dependency or a counterexample blocks approval. The 50 trials count as one native test. They exercise the port alone. Use `props` for rules that must also hold on the original. Neither sample proves equivalence for every input.

## Freeze properties

Compare a [handwritten Blood port](../examples/escape/port.blood) with Python’s `html.escape`. Use the [repository examples](install.md#use-the-repository-examples) and [native tools](install.md#install-a-compiler-for-the-node-cli) with Python 3.11+. Only run trusted code. Start with a fresh `.ports/html` workspace.

The six inputs cover empty text, punctuation, Unicode, an existing `&amp;` entity, quotes and a multiline tag. The [three properties](../examples/escape/properties.json) require no raw angle brackets, escaped quotes when requested and a result at least as long as the input. Those checks alone would let some wrong strings through. The gate also compares each result with Python’s answer.

```sh
blood-anything bridge examples/escape/escape.py escape .ports/html \
  --cases examples/escape/cases.json --port examples/escape/port.blood
blood-anything record .ports/html
blood-anything props .ports/html examples/escape/properties.json
blood-anything gate .ports/html --count 200 --seed 42
# gate: PASS  406/406 match (6 recorded, 200 fresh, 200 near)
```

Run `blood-anything call .ports/html examples/escape/cases.json` to see the six outputs. For example, `&amp;` becomes `&amp;amp;`. The external-module warning is expected: Python’s standard library is outside the local source snapshot. Keep the Python version stable when repeating the comparison.

A rules file maps names to predicates such as `"len(result) >= len(a0)"` and `"result in [0, 795]"`. Predicates may use `result`, `a0`, `a1` and so on, scalar literals, lists or tuples for membership, comparisons, `len`, `and`, `or` and `not`. Boolean operands are all evaluated. There is no arbitrary Python execution. Each expression must reference the result and return a boolean.

For a Rust `Option` or `Result`, [use the typed predicate forms](rust-results.md#state-a-rule). Test which arm returned and the precise value inside it.

The command checks the recorded answers and adds the rules once to `record.json`, invalidating any previous gate. The recorded calls and answers stay unchanged. A property that fails on a fresh original answer fails the gate even if the port matches every call. Review the proposed rule with the owner. A property that holds on every sample can still be wrong.

## Limits

The checks assume trusted code, a stable environment and a single writer. Fingerprints help find accidental changes. They do not authenticate a workspace supplied by someone else. The Node gate checks its recorded runtime and local dependency snapshot. It also fingerprints a supplied test script. A regression group replays previously discovered mismatches when those calls are absent from the new seed. External packages, computed imports, toolchain binaries and environment variables remain outside that snapshot. Discovery and the effect screen are heuristics. A successful test cannot rule out deliberate memorization, hidden dependencies or side effects. Review the implementation itself before enabling it.
