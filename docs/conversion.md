# Translate a function

Start by asking which functions the converter can read. These commands do not import the project.

```sh
blood-anything plan examples
blood-anything plan examples/pricing.mjs --function shipping --types 'i64,bool->i64' --json
blood-anything bridge examples/pricing.mts shipping .ports/preview --draft
blood-anything brief .ports/preview
```

Inspect the generated `port.blood`, the input matrix and the source. Discovery skips hidden, generated and dependency trees. The plan includes skipped file errors in its JSON. In Go, discovery recognizes `new` with either a type or an expression (Go 1.26 and later) and classifies each function separately. Discovery for languages other than Python is approximate. Always confirm the actual export and its callers.

| Decision | What to do |
| --- | --- |
| `automatic` | Review the generated code and run `convert` or record and gate the preview. |
| `needs_types` | Supply `--types`, use `convert --cases FILE` or capture a trusted Python or ESM workload. |
| `manual` | Read the diagnostic. For a supported boundary use `bridge` without `--draft` and write `port.blood`. |
| `outside_contract` | Inspect the risk. Split off a pure function or use whole-program fixtures. |
| `unreadable` | Resolve the source or parser error before starting a migration. |

For the Node CLI, `--types` fills in a missing signature. It cannot replace a declared parameter or result with a different type. The same rule applies when inferring a contract from calls.

For a preview, continue with `blood-anything record .ports/preview` and `blood-anything gate .ports/preview`. For a direct conversion, use a new destination.

```sh
blood-anything convert examples/pricing.mjs shipping .ports/js \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
blood-anything brief .ports/js --json
blood-anything library .ports/js packages/fees --name fees
```

## How much is automatic?

The Node CLI reads source files with bundled Tree-sitter grammars. It lowers supported syntax into a common statement tree, checks scalar types and emits Blood. It only visits the requested function and supported local helpers.

- Shared forms include scalar literals, arguments, straight-line local bindings, explicit returns, guards, returning branches, conditionals, comparisons, boolean operators, addition, subtraction, multiplication and string concatenation.
- Python adds annotated nonrecursive helpers from the same file, chained comparisons, `abs`, two-argument `min` and `max`, string membership, prefix and suffix tests, literal replacement and length. Python floor division and modulo with nonzero literal divisors retain negative operand behavior.
- JavaScript and TypeScript support named exported functions and arrow functions, simple local declarations, `Math.min`, `Math.max`, `Math.abs`, string length, `startsWith`, `endsWith` and `includes`. Check that numeric inputs really are integers and avoid coercions.
- Ruby supports simple top-level methods, implicit final results, postfix return guards, string length and predicates, and integer floor division or modulo by a nonzero literal.
- Go supports simple single-file functions, short declarations, selected `strings` helpers, byte length and integer division or remainder by a nonzero literal. Recording also accepts `[]int`, `[]string` and `[]bool` as arguments and results. A nil slice returned by Go is rejected because the vector contract requires an array.
- Rust supports public standalone functions, immutable and mutable bindings, range loops, tail expressions, returning guards, widening to `i64`, signed division and remainder by a nonzero literal, string predicates, replacement and simple `match` expressions on a local name. Keep a final wildcard after literal, alternative or integer range arms. For `Option` and `Result`, use explicit variant arms, `if let`, a diverging `let … else` or matching `?` propagation. See [failure order and eager defaults](rust-results.md#keep-the-first-error). Guarded patterns require a hand port. Try the [postage example](../examples/rust).
- C (`.c`) supports standalone C11 functions compiled with Clang (`int32_t`, `int64_t`, `long`, `long long`, `bool`, `double`, `const char *`), including mutable locals, `for`/`while` loops, compound assignments, `strlen`, and ternary conditionals.
- Bash (`.sh`, `.bash`) discovers functions without running them and observes scalar `i64`, `f64`, `bool` (exit code 0/1 or `true`/`false`), and exact UTF-8 `str` results against a reviewed Blood port.
- Python, JavaScript, TypeScript, Ruby, Go, Rust and C support mutable locals, compound assignments (`+=`, `-=`, `*=`), `while` loops, and range/C-style `for` loops with `break`/`continue`. Unannotated same-file helpers in Python, JavaScript and Ruby infer their return type from call-site scalar types.
- Explicit `--types` contracts also accept `f64`, `Vec<i64>`, `Vec<str>` and `Vec<bool>` alongside scalar types (`NaN`, `Infinity`, and `-0` remain rejected).

Dynamic dispatch, exceptions, complex scopes, unsupported calls and side effects need review. For example, [the HTML port](../examples/escape) translates Python's standard-library behavior by hand. A static translation can be wrong when intermediate arithmetic differs.

### Standalone Rust

The observer compiles a fresh Rust 2021 module with `rustc -C overflow-checks=yes`. Use `pub fn` and an ASCII identifier. Arguments can be `i32`, `i64`, `bool`, `String` or `&str`. Results can also be `usize`. For a declared absence or failure, review [Rust Option and Result contracts](rust-results.md). Inputs and results still obey the signed 32-bit wire limit for integers. The same restriction applies when a hand port uses `--types`. The observer frames strings by byte count and checks the whole answer stream. A panic, extra output, or a wide result stops the recording.

Use a self-contained source file. The observer does not resolve a Cargo workspace, conditional features, build scripts or external crates. The planner catches common external imports and file inclusions. Compilation is the final check. Choose a compiler that supports your source syntax. Review [Rust overflow checks](https://doc.rust-lang.org/rustc/codegen-options/index.html#overflow-checks) and [string length](https://doc.rust-lang.org/std/primitive.str.html#method.len) when the production build differs.

## What a pass means

String length varies by source. For `"a🙂"` Python and Ruby count two code points, JavaScript and TypeScript count three UTF-16 code units, and Go and Rust `str::len` count five UTF-8 bytes. Rust `.chars().count()` returns two. Check multibyte examples near each length threshold.

The integer wire domain is signed 32-bit even though Blood uses `i64`. Where the source contract already limits all integer inputs, set `--int-range LOW HIGH` when creating the workspace. Inspect intermediate overflow, JavaScript precision and fixed-width Go or Rust arithmetic separately. Unsupported results, exceptions and out-of-domain values block approval.

`brief DIR --json` gives a local next step without printing the recorded calls. A failed differential check should lead to a focused regression test and the same seed and count, then a fresh seed. `confidence DIR` verifies current artifacts and reports missing evidence. See [the gate](gate.md) and [delivery](rollout.md).
