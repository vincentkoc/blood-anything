# From a workload to a caller

## Choose and record

```sh
blood-anything analyze examples
blood-anything worth-it examples examples/exercise.py
blood-anything bridge examples/pricing.py shipping .ports/fees --draft
blood-anything record .ports/fees --from-tests examples/exercise.py
blood-anything gate .ports/fees --seed 42
blood-anything bench .ports/fees --rounds 5
```

The Node CLI uses bundled Tree-sitter grammars. `analyze` lists top-level candidates and risk flags without loading source modules. It skips hidden, generated and dependency directories and ignores symlinks. `plan` adds the translation decision.

`worth-it` runs a trusted Python or ESM script with profiling enabled. Use `--min-calls 5` to discard low call counts and `--limit 10` to keep the ten largest inclusive times. The suggested command is a static review. The speedup ceiling divides the whole run time by the time left if the function and its callees took zero time. Inclusive times overlap. Never add the ceilings. A short test script is useful for testing capture, but timing an actual workload better informs a migration decision.

`--from-tests` captures up to 10,000 synchronous calls in the main Python thread or through a named ESM import on the main Node thread. It preserves order and repeats. The script must call the exact top-level function in the recorded file. Captured results must agree with a fresh run of the original. Failed scripts, empty traces and unsupported values block recording. Use a script that exercises the function directly, without worker processes. The script runs from the current directory. The recorder checks the workload and its statically resolved local files for changes. Review dynamic imports, external packages and other fixtures separately.

For ESM, use Node 24+ and a separate `.js`, `.mjs`, `.ts` or `.mts` script. A [synchronous Node module hook](https://nodejs.org/download/release/v24.14.0/docs/api/module.html#moduleregisterhooksoptions) observes calls through the selected named import, including aliases and re-exports. The original module keeps its own file URL. The script must finish normally. Invocations inside the source module, a default import of the same function, another process or a worker are outside this trace. The recorder refuses a second URL identity for an observed module, such as a query suffix. A wrapper can affect identity comparisons and cyclic modules. Check important fixtures directly and compare with an uninstrumented run.

```sh
blood-anything worth-it examples examples/exercise.mjs --limit 5
blood-anything capture examples/pricing.mjs shipping examples/exercise.mjs trace-cases.json
blood-anything convert examples/pricing.mjs shipping .ports/traced --from-tests examples/exercise.mjs
blood-anything confidence .ports/traced
```

`capture` is an optional review step. It runs the workload, checks its answers against a fresh invocation, and writes only the argument arrays to a new private file. Use a private ignored path when working with real data. For direct conversion, `--from-tests` performs its own recording and pins local workload dependencies. Use `--cases` instead to freeze reviewed rows independently of the test script.

[The workload](../examples/exercise.mjs) checks three calls to the shipping function. All three must match the recorded source answers and the fresh run. Node profiling wraps eligible named exports, skips the script itself and counts synchronous call time, including callees. The observed share includes instrumentation overhead. A low count or no calls can mean the workload missed an import path.

Use `--draft` to preview [automatic translation](conversion.md) without running the project. For other functions, omit it and implement the generated signature. Check integer overflow and string semantics by hand.

## Measure before switching

The Node CLI requires current approval for `bench`. When the approved domain is narrower than signed 32-bit inputs, the first line shows the integer range. The same restriction applies to timing sweeps, mutation trials and canaries. By default it rechecks and times the entire approved sequence. Use `--cases FILE` to supply reviewed argument arrays. A supplemental comparison runs before timing. A counterexample blocks approval and joins the regression history.

Each side gets one unmeasured warm-up, followed by 1–31 measured pairs. The first side alternates. Each driver processes one batch at a time, with a fresh child process per batch. The CLI builds Go and Rust observers before timing. The median includes process startup, serialization, I/O, the driver's own validation and result decoding. The final equality check is outside both timed regions. A wrong answer in any round discards the measurements. `--json` includes each duration, compiler, runtime, gate ID and the ratio of original to native median duration. A ratio above one means this native batch took less time. It says nothing about an individual wrapped call or a deployed service.

### Compare batch sizes

```sh
blood-anything bench .ports/fees --batch-sizes 1,16,128,1024 --rounds 7 --json
```

Choose 2–10 strictly increasing sizes from 1 to 10,000. Each batch starts at the first input and cycles through the same sequence if necessary. `repeated_positions` reports the number of positions beyond that first traversal. The full input sequence must pass before any timing is reported, even if the largest batch is shorter. With `--cases`, use a representative ordered workload.

The smallest qualifying tested size appears in `sustained_from`. Blood must have both a lower median and a majority of paired wins at that size and every larger tested size. At least three pairs and two qualifying sizes are required. A null result means no sustained lead was observed. Review the raw samples and repeat on the intended host. This is a descriptive rule for a process boundary, without a statistical confidence guarantee.

## JavaScript and TypeScript switch and rollback

Install the [package](install.md#install-in-a-project) in the consumer. A global npm or Homebrew installation alone does not add a module to the application's dependencies. For the sample below, put `consumer.mjs` next to `pricing.mjs` and create the workspace with this Node CLI.

```sh
blood-anything convert pricing.mjs shipping .ports/fees --cases cases.json
```

```js
import { bind } from "@vincentkoc/blood-anything";

const shipping = await bind(
  new URL("./pricing.mjs", import.meta.url),
  "shipping",
  new URL("./.ports/fees/", import.meta.url),
);
console.log(shipping(4999, false));
```

The import loads the trusted original. Keep a stable source tree and restart the caller after changing modules. The returned function is synchronous. TypeScript callers can use `bind<typeof import("./pricing.mjs").shipping>` for a typed export. Runtime checks still apply.

```sh
node consumer.mjs
blood-anything shadow .ports/fees
node consumer.mjs
blood-anything route .ports/fees
# Only after approval to switch callers
blood-anything enable .ports/fees
node consumer.mjs
blood-anything disable .ports/fees
node consumer.mjs
```

Each invocation reads the route. Only the wrapper changes. A new gate has a different ID, even when it passes. Disable the route before a recheck. A native error or an out-of-contract call fails closed in native mode. Use `call(dir, rows)` for batches.

Shadow mode returns the original answer or rethrows the original exception. Use it only on pure functions. A mismatch or an in-domain execution failure blocks the current implementation. Disable, investigate and repair before gating again. By default the local marker stores only the gate ID and event kind. `shadow --keep` explicitly records a mismatching call and original answer in the private regression history. Review privacy requirements first. A call outside the contract triggers a warning and leaves the approval unchanged. An optional `onWarning(code)` handler receives a category only. If saving fails, disable the route immediately and inspect the workspace.

See [verifier controls](verifier.md) for the trust model. An exported copy has its own lifecycle.

## Python switch and rollback

Use the Python SDK for this section, including the workspace. Install the package into the application environment. Wrap the function in the consumer, keeping the original module intact. Use an absolute workspace path if the working directory varies.

```python
from blood_anything import bind
from examples.pricing import shipping as original

shipping = bind(original, ".ports/fees")
print(shipping(4999, member=False))
```

The wrapper reads the route on each call. Exercise the consumer after each change.

```sh
python3 -m blood_anything shadow .ports/fees   # return original answers, warn on differences
python3 -m blood_anything enable .ports/fees   # require the current passing gate and run Blood
python3 -m blood_anything disable .ports/fees  # return to the original even after a failed gate
```

Only wrapped callers change. The native route rejects stale approvals, invalid arguments and runner failures. Every new gate has a new ID. Disable before rechecking a live port, review the result, then explicitly re-enable. Shadow runs both implementations, so restrict it to pure functions. The wrapper starts a process per call. To batch calls, use `blood_anything.call(".ports/fees", [[4999, False], [5000, False]])`.

## Standalone executable and Node

```sh
blood-anything export .ports/fees .ports/distribution
node --input-type=module -e '
  import { port, batch } from "./.ports/distribution/index.mjs";
  console.log(port(5000, false), batch([[4999, false], [0, true]]));
'
printf '%s\n' '[{"a0":4999,"a1":false}]' | .ports/distribution/runner
```

The new directory contains the tested `runner`, a public `contract.json` and `index.mjs`. No original source or recorded data is copied. The binary is for the build OS and architecture. Node 24+ validates the binary fingerprint, argument types and recorded integer bounds. Direct executable users must enforce the contract themselves. The runner reads a JSON array of objects keyed by positional index and emits one JSON value per line.

An export is independent. Disabling a wrapper or changing a gate does not revoke an existing copy. Keep the previous deployment available for rollback.

## Blood source library

After a passing gate, export the implementation as an independent dependency.

```sh
blood-anything library .ports/fees packages/fees --name fees
```

The CLI builds a second Blood package that calls `fees.port`. It checks the entire approved input sequence against the approved binary. If your compiler, inputs or workspace changed, resolve the difference and gate again. The destination must be new.

Add `packages/fees` to the members of your Blood workspace. For a sibling package in `packages/shop`, include this dependency in its `package.blood`.

```blood
Dep { name: "fees", source: .Path { path: "../fees" }, caps: [] }
```

Use `fees.port(5000, false)` directly. The library contains `package.blood`, `lib.blood` and `contract.json`. Review the port source, including comments, before sharing. No fixture or test file is packaged. The caller must enforce the argument contract, including signed 32-bit bounds or any narrower range. Run the consuming project's tests with the exported source before shipping. The library is a separate copy and has no live routing.
