# Find and fix a shipping error

The default `blood-anything demo first-port` runs this check against JavaScript. Here you’ll do it by hand against the [Python original](../examples/pricing.py), so you can see which check catches the bug. You’ll change only the candidate in `.ports/repair`.

Start at the repository root after [getting the examples](install.md#use-the-repository-examples) and [setting up the compiler](install.md#install-a-compiler-for-the-node-cli). You also need Python 3.11+ for the original, not the Python SDK. Run trusted code only. Keep `.ports/` private. Start with a new workspace and use the same shell throughout.

## 1. Save the original answers

```sh
blood-anything bridge examples/pricing.py shipping .ports/repair \
  --cases examples/cases.json --port examples/wrong.blood
blood-anything record .ports/repair
blood-anything diff .ports/repair
```

`bridge` prepares a workspace without importing the source. `record` runs the original. `diff` checks the candidate against those saved answers:

```text
diff: PASS  3/3 match (3 recorded)
```

The [cases](../examples/cases.json) cover a nonmember at $49.99, another at $75 and a member at $0. Both versions agree on all three. What happens one cent above the first subtotal?

## 2. Try nearby inputs

This command should exit **1**. Run it separately from the repair commands.

```sh
blood-anything gate .ports/repair --seed 42
```

```text
gate: FAIL  102/103 match (3 recorded, 50 fresh, 50 near)
--seed 42 --count 50
{"index":53,"group":"near","args":[5000,false],"expected":0,"actual":795}
```

The original makes shipping free at `>= 5000` cents. The [candidate](../examples/wrong.blood) uses `> 5000`. The mismatch is in the `near` group, not the three recorded examples. An exit code of `2` means the check could not finish: [check the tools](install.md#check-your-setup) before changing the port.

## 3. Fix the candidate and keep the evidence

Review the [corrected function](../examples/shipping.blood), [native test](../examples/port_tests.blood) and [two rules](../examples/properties.json). The following commands replace the deliberately incorrect workspace copy and add the test and rules. They do not change the original or its recorded answers.

```sh
cp examples/shipping.blood .ports/repair/port.blood
cp examples/port_tests.blood .ports/repair/
blood-anything props .ports/repair examples/properties.json
blood-anything gate .ports/repair --seed 42
blood-anything gate .ports/repair
blood-anything confidence .ports/repair
```

The first check repeats the failing seed. Expect `103/103` matches. The second chooses a new seed. Its total can change because the verifier retains earlier counterexamples that the new sample misses. `confidence` checks the current evidence; it doesn’t switch callers.

## Bring your own function

Use `plan` to [inspect the supported syntax](conversion.md). `convert` (alias `go`) records, translates, compiles and checks a supported function. To provide a reviewed implementation, add `--port path/to/port.blood`. To start from a typed stub, use `bridge` without `--port` and read `PORT.md`. Implement `port` without a namespace or `main`.

For an unannotated function, you can infer a signature from known calls instead.

```sh
blood-anything record examples/pricing.mjs shipping examples/cases.json .ports/js
cp examples/shipping.blood .ports/js/port.blood
blood-anything build .ports/js
blood-anything gate .ports/js --json
```

## Source languages

| Source | Runtime | Static types for bridge and convert |
| --- | --- | --- |
| Python | Python 3.11+ | Scalar annotations or `--types` |
| JavaScript | Node 24+, named ESM exports | `--types 'i64,bool->i64'` |
| TypeScript | Node 24+, erasable types | Simple annotated exported functions or `--types` |
| Ruby | Ruby 2.6+, top-level methods | `--types` |
| Go | Go 1.19+, standalone source file | Named parameters and one scalar return |
| Rust | `rustc` 1.63+, standalone Rust 2021 module | Public `fn` with scalar parameters and a scalar, `Option` or `Result` return |

```sh
blood-anything convert examples/pricing.mts shipping .ports/ts
blood-anything convert examples/pricing.rb shipping .ports/rb --types 'i64,bool->i64'
blood-anything convert examples/pricing.go Shipping .ports/go
blood-anything convert examples/pricing.rs shipping .ports/rs
```

The [Rust postage example](../examples/rust) includes a private helper, string and integer patterns, branch thresholds and a separate Blood consumer. [Port a fallible quote](rust-results.md) to check both the success and exact error payloads. The [three-function inventory example](rust-results.md#keep-the-first-error) follows `?` through private helpers and checks which error wins.

For a trusted JS or TypeScript workload, the Node CLI can rank observed exports and record calls directly. Review [the limits of capture](rollout.md#choose-and-record) first.

```sh
blood-anything worth-it examples examples/exercise.mjs --limit 5
blood-anything convert examples/pricing.mjs shipping .ports/traced --from-tests examples/exercise.mjs
```

For a Python workload, try `blood-anything convert examples/pricing.py shipping .ports/py --from-tests examples/exercise.py`. The optional Python SDK offers a separate entry point via `python3 -m blood_anything`. Keep each workspace on the frontend that created it.

The function contract covers synchronous calls of fixed positive arity, with one exact type per column and a single return type. Use booleans, UTF-8 strings without NUL inputs or signed 32-bit integers carried in Blood `i64`. The Rust frontend also accepts one layer of `Option` or `Result` around these return values. For partial integer domains set `--int-range LOW HIGH` on `bridge` or `go`. The gate records the restriction and the bindings enforce it on every integer input. Exceptions, side effects, objects, floats and stateful behavior are outside this contract. Throws and unsupported probes block the check.

## Convert the JavaScript version

To reproduce the workspace used by the [verifier guide](verifier.md), run the following from the repository root. Use a new `.ports/shipping` directory.

```sh
blood-anything convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
blood-anything call .ports/shipping examples/cases.json
```

Expect `103/103` matches and `results [795,0,0]`.

## After a pass

Use `blood-anything confidence .ports/shipping` after the [direct conversion](#convert-the-javascript-version). To create a standalone Blood library and test it from a separate consumer, run `blood-anything library .ports/shipping packages/fees --name fees` with a fresh destination. [Compare batch sizes and try shadow mode](rollout.md) before switching any callers.

[All guides](README.md) · [Gate details](gate.md) · [Command reference](commands.md)
