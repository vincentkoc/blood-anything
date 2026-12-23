# Check a port in a second job

The source job knows how to load the original. A separate builder can compile the Blood port with just a pinned sample and a candidate file. A deployment job can check the exact exported Node client without Blood or the original runtime.

This workflow follows [Rust Anything's two-job check](https://github.com/erkamyaman/rust-anything/blob/b6bc1c31c7d68382ffc10ae0a1c32036d4b0efae/docs/how-it-works.md#check-one-boundary-in-two-jobs). A passing replay describes one sample. It cannot approve a workspace, create a gate, raise coverage counts or enable a caller.

## Save in a trusted source job

Start in a checkout with the Node CLI, Rust, Blood and Clang available. The [fallible quote](rust-results.md) covers both tags, including distinct failure reasons.

```sh
src=examples/rust/returns
blood-anything convert "$src/postage.rs" postage .ports/postage \
  --cases "$src/cases.json" --props "$src/rules.json" \
  --tests "$src/tests.blood" --seed 66
blood-anything contract save .ports/postage .ports/postage.sample.json --json \
  > .ports/postage-receipt.json
blood-anything export .ports/postage .ports/postage-client
node -p 'require("./.ports/postage-receipt.json").sha256'
```

Pass that last value to the checking job through a **separate trusted job output** named `SAMPLE_SHA256`. Transfer the sample privately. Preserve the executable bit on `runner` if shipping the client too. Use an artifact channel that preserves exact bytes. Do not accept a replacement digest supplied alongside an unknown sample. The digest detects changes relative to the trusted output. It cannot authenticate whoever chose the original data.

There are two possible samples.

| When you save | What gets checked |
| --- | --- |
| After `record` and before the first gate | The source fingerprint, runtime, dependencies, recording and cases must agree. Include the recorded calls and retained regressions. You can still have a placeholder in `port.blood`. Freeze any required properties first. |
| After a passing gate | Include the exact gate sequence and pins for the exported client. Approval must still be current, including checks on the live inputs, verifier, challenges and executable. A failed or interrupted gate blocks saving. |

The sample contains private inputs, expected answers, the wire signature, test source, frozen expressions and fingerprints. Treat it like source code. Native tests run in the build job. Keep samples out of source control, deployment bundles, logs and public CI artifacts. The destination must be new.

## Verify a trusted candidate

Transfer `.ports/postage.sample.json` and `.ports/postage/port.blood` as `sample.json` and `port.blood`. Use a compatible version of the CLI and supply the digest from the source job. The inspector checks the digest and the sample format without compiling or executing code.

```sh
blood-anything contract inspect sample.json --sha256 "$SAMPLE_SHA256"
blood-anything contract check sample.json port.blood --sha256 "$SAMPLE_SHA256" --json
```

The second command invokes Blood and Clang, runs the included native tests, checks the minimum test count and replays the sample in the recorded order and a second order with repeats. It checks exact answers and frozen predicates. For this example expect `matched: 107`, `native_test_count: 2`, `properties: 4` and `approval: false`. The original Rust module and compiler can be absent. Blood source can be rebuilt on a different supported platform.

### Require a minimum scope in CI

Choose these requirements in the checking job. A digest pins bytes, including any limits chosen by the source job. It does not say whether that scope suits a caller.

```sh
blood-anything contract check sample.json port.blood --sha256 "$SAMPLE_SHA256" \
  --require-gate --require-full-range --json
```

- `--require-gate` refuses a recording saved before a passing gate. It still permits a gate with an explicitly bounded domain.
- `--require-full-range` refuses any narrower integer interval. A port with no integer parameters satisfies this condition. Allowing the full signed 32-bit range does not mean every value was tested.

Use either flag or both with `save`, `inspect`, `check` or `client`. A policy failure exits with 2 before writing a sample or opening the candidate. The checking job must pass its own flags, even when the producer also used them. Inspect the exact probe counts and requested operations separately. Keep raw output and diagnostics private.

## Check the exported client

Run on the OS and architecture of the export. Copy the entire `postage-client` directory. This path requires a gate sample and the installed Node CLI. It does not rebuild the port or execute native test sources.

```sh
blood-anything contract client sample.json postage-client --sha256 "$SAMPLE_SHA256"
```

The check validates the exported runner, wire manifest, binding and optional outcome decoder against the saved file digests. It uses a temporary copy of those files and exercises the public `port` and `batch` calls in fresh processes. Edited or missing files, links in place of regular files and lost executable permissions stop the check.

A mismatch exits with 1. A digest, tool, format or build error exits with 2. Compare `scope`, `int_range` and `total` alongside the status. A narrower interval is printed on the first line of each local contract verdict. Keep contract output private. Three recorded examples can pass while a gate probe exposes an incorrect boundary. A later source change or failed live check cannot propagate into a sample that already left the source job. Recheck the current workspace before delivery.
