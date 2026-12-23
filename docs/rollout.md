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

`analyze` scans files without loading them. It ranks functions by heuristic risk flags. It skips hidden, generated and dependency directories and ignores symlinks. Python discovery uses the AST. JavaScript, TypeScript, Go and Ruby discovery is approximate.

`worth-it` runs a trusted Python script with profiling enabled. The speedup ceiling divides the whole run time by the time left if the function and its callees took zero time. Inclusive times overlap. Never add the ceilings. A short test script is useful for testing capture, but timing an actual workload better informs a migration decision.

`--from-tests` captures up to 10,000 synchronous calls in the main Python thread, preserving order and repeats. The script must call the exact top-level function in the recorded file. Captured results must agree with a fresh run of the original. Failed scripts, empty traces and unsupported values block recording. Use a script that exercises the function directly, without worker processes. The script runs from the current directory with its own directory available for imports.

`--draft` supports a single Python return expression with positional arguments, boolean and integer constants, arithmetic with `+`, `-`, `*`, comparisons, boolean operators and conditional expressions. For more complex functions, omit the flag and implement the stub. Check integer overflow and string semantics by hand.

`bench` alternates original and native batches and excludes a warm-up pair. Every answer must match. Use `--cases FILE` for another workload. The medians include process startup and transport. Go observation also includes compilation. These numbers describe this batch driver. Measure the real application separately.

## Python switch and rollback

Install the package into the application environment. Wrap the function in the consumer, keeping the original module intact. Use an absolute workspace path if the working directory varies.

```python
from blood_anything import bind
from examples.pricing import shipping as original

shipping = bind(original, ".ports/fees")
print(shipping(4999, member=False))
```

The wrapper reads the route on each call. Exercise the consumer after each change.

```sh
blood-anything shadow .ports/fees   # return original answers, warn on differences
blood-anything enable .ports/fees   # require the current passing gate and run Blood
blood-anything disable .ports/fees  # return to the original even after a failed gate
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

An export is independent. Disabling the Python wrapper or changing a gate does not revoke an existing copy. Keep the previous deployment available for rollback.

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
