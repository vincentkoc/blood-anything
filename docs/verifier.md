# How to challenge a Blood verdict

The most useful takeaway from [Mojo Anything's review of Rust Anything](https://github.com/msaelices/mojo-anything/blob/184783ed0e8ab4e558b363d2acf80b2347a5aada/docs/lessons-from-rust-anything.md) is to test which fault a verifier catches. A broken toolchain can reject every candidate, including the good one. That proves very little about the comparison.

## Run the checks

The Node package includes a native calibration drill. Use `blood-anything selftest` for a JavaScript control or `blood-anything selftest --all` to require all supported source drivers. The drill tests the classifier as well as the outcome. For example, a port with a wrong cutoff must compile and match the original three recordings, then fail on the actual boundary. A missing compiler cannot satisfy that check.

Start from the [JavaScript port](first-port.md#convert-the-javascript-version).

```sh
blood-anything verifier --json
blood-anything canary .ports/shipping
blood-anything mutate .ports/shipping --limit 8 --json
blood-anything challenge .ports/shipping examples/cases.json --json
blood-anything report .ports/shipping --markdown shipping.md --junit shipping.xml
```

- `verifier` fingerprints the CLI modules, standalone client and outcome decoder, source drivers, harness, installed grammar bytes, Node version, OS and architecture. A different verifier requires a fresh gate. The compiler and original runtime versions also appear in local evidence.
- `canary` replays the exact approved inputs, then alters every expected answer in memory without changing its scalar type. All original answers must match and all altered answers must disagree.
- `mutate` changes one supported comparison, boolean operator or boolean constant at a time in a temporary copy. Each variant faces the exact approved input sequence. Only mismatching answers count as detection. Invalid builds and execution errors are inconclusive. A survivor may have the same semantics. `--strict` exits 1 for survivors, inconclusive trials or no detections. The variant limit bounds the run, and the report says when the list was truncated.
- `challenge` accepts another file of argument arrays. It checks the baseline again, then compares the original and the approved binary, including frozen properties. A passing challenge leaves the earlier approval intact. A failed or interrupted challenge prevents reuse. The first new counterexample joins the regression history without replacing `cases.json` or the recorded answers.
- `shrink DIR` runs after a mismatch, before editing. It tries smaller integers in range, false booleans and shorter strings. It rechecks a candidate in isolation. `--budget` bounds the search. It never rewrites a gate or its cases.
- `report` reads the current evidence without running the original. Its explicit allowlist omits project paths, raw calls, property labels, hashes and diagnostics. It returns 1 for a mismatch or property failure, 2 for missing or stale evidence. A restricted input domain sets `restricted_integers` in the public summary, marks the verdict in Markdown and adds `blood.integer_inputs=restricted` to JUnit. The bounds stay in the private workspace. Output files must be new. JUnit represents each nonempty group and any failed property check. It records stale evidence as an error.

## Follow upstream changes

```sh
blood-anything drift .ports/shipping --source other-version/pricing.mjs --json
blood-anything drift .ports/shipping
blood-anything fuzz .ports/shipping --count 100 --seed 123 --json
```

`drift` runs the trusted original against historical answers. The function name, language and scalar contract must still fit. It compares the recorded cases, the exact probes from a passing gate and retained regressions. Without a passing gate only the recorded calls and retained failures are available. It checks hashes before and after execution, repeats the calls in reverse order and reports the first differing answer. Workload recordings contribute their calls. The original workload script stays idle.

Use `--source` for a different file, even if the old source and binary are gone. An alternate revision cannot authorize a port or change the existing approval. With no override or with the same source path, the CLI checks the live original. A disagreement, error or interruption suspends that approval until the next successful gate. A later matching drift report alone cannot restore delivery. Review `changes` even when answers match. A changed source, runtime or dependency needs a new workspace. A drift check never rewrites the baseline.

## Test beyond a passing sample

`fuzz` requires an approved port. It rechecks the original answers and binary, then evaluates up to `--count` fresh and nearby calls **per group**, excluding every input in that gate. The new calls are distinct within this run. Separate fuzz runs can overlap. Repeating the same seed on the same approval reproduces the same sample. `added` counts new calls. `replayed` counts earlier probes beyond the recording. An exhausted finite domain returns `EXHAUSTED` with exit 2 and no invented comparison.

A passing run leaves the gate sample and delivery evidence unchanged. A discovered counterexample goes into the regression history and blocks reuse. Keep the failing case, inspect `shrink`, then repair and gate again. The extra cases do not replace a gate, extend its approved coverage or relax its required budget.

## Acceptance scenarios

Use a known good port and an intentionally changed implementation under identical conditions. A regression test should check the precise failure reason and preserve the original fixtures.

| Risk | Negative control | Success criterion |
| --- | --- | --- |
| Overfitting | A port that only handles recorded values | Recorded calls match and a held-out call fails. |
| Bad boundary | A strict comparison at an inclusive cut point | The exact threshold appears in a counterexample. |
| Encoding | Count bytes for JS string length | A multibyte case distinguishes the two functions. |
| Suppressed work | Exit zero with no results, drop a row, repeat another row | No successful comparison. Require one result per requested call in order. |
| Declared error | Return `Ok(7)` or `Err(8)` when the source returns `Err(7)` | Reject the wrong tag and wrong payload independently. A panic must stop observation. |
| Runtime error | Throw, panic, hang, crash or emit malformed data | Stop with a diagnostic. No accepted exception or skipped input. |
| Side effects | Write to a stream, mutate a Ruby string, depend on a counter | Reject unsupported effects and order-dependent answers. Keep non-observable side effects outside the contract. |
| Stale source | Edit an imported helper without changing its importer | Require a fresh recording for a changed file in the tracked dependency set. |
| Stale port | Edit the source, native tests or executable after approval | Refuse a stale call, switch or export. |
| Weakening | Remove a rule, test, input or metadata file | Preserve the stronger contract or require explicit review before starting over. |
| Interrupted build | Leave a previous executable beside an incomplete gate | A consumer must require the current passing receipt. |
| Misleading benchmark | Change the result or compare a parallel run with a serial one | Discard mismatches. State the driver, transport, concurrency and startup included. |
| Inflated application claim | Check a pure function but omit a command or route | Require its own observed app contract. List unchecked side effects. |
| Hollow skill success | Produce a port that compiles but ignores its inputs | Challenge the result from an independent consumer, then deliberately break the implementation and require failure. |

This table defines review targets. See [the delivery checklist](parity.md) for remaining work. A digest can detect drift, but a party able to rewrite both evidence and verifier is outside the trust model. Work on trusted projects and keep captured data private.

## Deliberate limits

The portable scalar contract rejects lossy values, non-integral numbers, mutable objects and unsupported exceptions. A clean exit and a successful compile are insufficient to accept a port. Preserve those limits when extending a driver. For a future exception contract, distinguish the original exception class from driver errors and native crashes. For a future collection contract, observe post-call arguments and aliasing before admitting mutable inputs. No benchmark should be used as a correctness check.

## Regression map for the 16 lessons

These numbers follow the [Mojo review](https://github.com/msaelices/mojo-anything/blob/184783ed0e8ab4e558b363d2acf80b2347a5aada/docs/lessons-from-rust-anything.md). Each file below is a test under [tests/node](https://github.com/vincentkoc/blood-anything/tree/main/tests/node) unless a path says otherwise. From a checkout, run a pair with `node --test tests/node/gate.test.mjs tests/node/requirements.test.mjs`. Use the native prerequisites in the [contributor guide](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md).

| Lesson | What to try here | Where to check |
| --- | --- | --- |
| 1 | Match every example with the wrong cutoff. Demand the first disagreement on a fresh or nearby call. | `gate.test.mjs` |
| 2 | Break the compiler instead of the candidate. An unrelated failure must fail calibration. | `selftest.test.mjs` and `doctor-native.test.mjs` |
| 3 | Mutate a string, print to a stream or depend on call order. The function interface excludes these effects. | `observe.test.mjs` and `gate.test.mjs` |
| 4 | Keep the payload and flip success to error. Then panic in the source. A panic has no comparable result. | `compare-outcomes.test.mjs` and `rust-outcome-driver.test.mjs` |
| 5 | Refuse empty input, use disjoint probes and retain an earlier counterexample across seeds. | `probes.test.mjs` and `regressions.test.mjs` |
| 6 | Edit a dependency, delete recording metadata or compete with an active writer. Check that delivery stops. | `dependencies.test.mjs` and `workspace.test.mjs` |
| 7 | Cut the required probe budget or narrow the supported range. Reject a weakened renewal and label any smaller declared domain. | `requirements.test.mjs` and `verdict-range.test.mjs` |
| 8 | Drop a response or alter an approved binary. An earlier success cannot fill in missing evidence. | `native.test.mjs` and `gate.test.mjs` |
| 9 | Interrupt a workload or exceed the call limit. Refuse the incomplete trace. Input diversity and line coverage are different measures. | `trace.test.mjs` and `tests/test_workload.py` |
| 10 | Try a fraction, a nonfinite value or negative zero. The wire format has no floating point tolerance. | `contract.test.mjs`, `trace.test.mjs` and `workspace.test.mjs` |
| 11 | Compare the planner with actual preparation. Supplying a type cannot erase a conflicting declaration. | `plan.test.mjs` and `declarations.test.mjs` |
| 12 | Review pointer ownership and mutation before admitting C. This repository has no C function adapter. | [Open design work](parity.md#what-still-needs-a-separate-design) |
| 13 | Insert a wrong answer outside the measured subset. Withhold the timing result even if the timed rows all agree. | `bench-sizes.test.mjs` |
| 14 | Change a single successful Rust quantity while preserving its tag and passing predicates. Require an independent grade failure. | `grade-inventory.test.mjs` |
| 15 | Check the delivered client, then invalidate one required file. Report the actual sample and keep live approval separate. | `portable-client.test.mjs` and `report.test.mjs` |
| 16 | Before adding a runtime, exercise the existing adapters end to end. Confirm their native successes and precise refusals. | `demo.test.mjs` and the installed command `blood-anything selftest --all` |

The comparisons run trusted programs. No finite drill can establish that arbitrary submitted code is pure or that all inputs outside the tested contract will behave correctly.
