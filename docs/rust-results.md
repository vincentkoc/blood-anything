# Port a Rust function with declared failures

A caller can distinguish an invalid weight from an unavailable shipping service. Keep the result tag and the exact reason. The Node CLI can translate and verify a single layer of Rust [`Option<T>`](https://doc.rust-lang.org/std/option/enum.Option.html) or [`Result<T, E>`](https://doc.rust-lang.org/std/result/enum.Result.html) on the return side.

## Try a fallible postage quote

Run from the checkout with Rust 2021, Node 24+, Blood 0.0.19 and Clang available.

```sh
src=examples/rust/returns
blood-anything plan "$src/postage.rs"
blood-anything convert "$src/postage.rs" postage .ports/postage-check \
  --cases "$src/cases.json" --props "$src/rules.json" \
  --tests "$src/tests.blood" --seed 66 --count 50
blood-anything call .ports/postage-check "$src/cases.json" --json
blood-anything confidence .ports/postage-check --json
blood-anything library .ports/postage-check .ports/rates --name rates
blood-anything export .ports/postage-check .ports/postage-client
```

The [original](../examples/rust/returns/postage.rs) returns `Result<i32, &'static str>`. The generated Blood signature is `pub fn port(a0: i64, a1: bool) -> Result<i64, str>`. The seven recorded calls return the following values, in order.

```json
[{"err":"nonpositive"},{"err":"nonpositive"},{"ok":300},{"ok":800},{"ok":850},{"ok":3250},{"err":"too heavy"}]
```

The seed above also exercises 50 fresh and 50 nearby inputs, two native tests and four sampled predicates. See `coverage.variants` in the confidence report for counts from the recording and `checked.variants` for the full gate. A missing variant adds a warning. Include one case per distinct failure reason in the initial recording.

## Keep the first error

In [the stock example](../examples/rust/inventory/reserve.rs), missing stock takes priority over an invalid quantity. A standard customer cannot order more than ten, even when the item is available. A priority customer can. These rules make the order of the checks observable.

```sh
src=examples/rust/inventory
blood-anything batch "$src/manifest.json" .ports/inventory
blood-anything call .ports/inventory/reserve "$src/cases.json" --json
blood-anything call .ports/inventory/reason "$src/cases.json" --json
blood-anything fuzz .ports/inventory/reserve --seed 84 --count 100
blood-anything library .ports/inventory/reserve .ports/stock --name stock
```

The manifest builds three ports with eight common recorded inputs. The `reserve` gate also checks two native tests and [five predicates](../examples/rust/inventory/rules.json). For `[-1,0,false]` expect `{"err":"missing stock"}`, `false` and `"missing stock"` from the three workspaces `reserve`, `availability` and `reason`. Change `[20,11,false]` to `[20,11,true]` and the reservation changes from `{"err":"quota"}` to `{"ok":9}`. The [integration test](https://github.com/vincentkoc/blood-anything/blob/09115d93c6acf9d91a5a2e7bc24aa8052c9a0446/tests/node/rust-inventory.test.mjs) compares these projections on all 108 calls from the reservation gate.

### Expressions that carry a failure

- `?` can propagate an absent `Option` or a `Result` error of the same wire type from a private helper. Each helper has its own return type.
- Test a tag with `is_some`, `is_none`, `is_ok` or `is_err`. Convert with `ok_or`, `ok` and `err`, or select a scalar with `unwrap_or`.
- Match both tags in two unguarded arms. Bind a simple lowercase name or ignore the payload with `_`. An `if let` binding is local to its success branch. A `let … else` needs a returning alternative and [Rust 1.65 or later](https://blog.rust-lang.org/2022/11/03/Rust-1.65.0/).
- Check eager arguments on a successful receiver too. In `find(n).unwrap_or(code(n)?)`, if `find(7)` returns `Some(7)` and `code(7)` returns `Err(99)`, the enclosing function returns `Err(99)`. Moving `code(n)` into the missing arm changes behavior. The CLI's `selftest --all` includes that mistake.

Use a manual bridge for guarded patterns, closures, user-defined error conversions or a nested destructuring pattern. Supply the exact Rust signature or the complete wire signature when passing `--types`. For `postage` these are `"i32,bool->Result<i32, &'static str>"` and `'i64,bool->Result<i64,str>'`. Prefer inference for an annotated function.

## Map the boundary

| Source return | Blood return | Node value |
| --- | --- | --- |
| `Option<bool>` | `Option<bool>` | `null` for `None`, otherwise `true` or `false` |
| `Option<&str>` | `Option<str>` | `null` or a string, including the empty string |
| `Result<i32, String>` | `Result<i64, str>` | `{ok: number}` or `{err: string}` |
| `Result<&str, &str>` | `Result<str, str>` | `{ok: string}` or `{err: string}`, even when both payloads can be identical |

Both payload positions accept `i32`, `i64`, `usize`, `bool`, `String`, `&str` and `&'static str`. The entire observed integer value must fit the signed 32-bit wire range. Arguments remain scalar. Nested variants, error types defined by the application, arbitrary generics and thrown exceptions are outside this contract. Only the Rust frontend infers a return variant. A port can use explicit constructors in typed return positions, returning branches and supported match arms. For unsupported syntax, inspect the plan and use a manual bridge when the boundary is supported.

The Rust driver uses a one-byte tag and a typed payload. The native Blood runner encodes `Option` with the standard JSON encoder and explicitly matches `Result`. The receiver checks exactly one tag and validates the payload, including integer syntax and range. A panic, unwinding, unexpected output, overflow, crash, malformed reply or missing row aborts the check. A failing build cannot count as a matched error. Use `selftest --all` to exercise these distinctions with real Rust and Blood programs.

## State a rule

In the [rules file](../examples/rust/returns/rules.json), `is_ok(result) == (1 <= a0 <= 30000)` checks which weights succeed. `err_is(result, "too heavy") == (a0 > 30000)` verifies the reason. Use `is_ok`, `is_err`, `ok_is` and `err_is` for results, or `is_some`, `is_none` and `some_is` for options. All predicate operands are checked, including those for an unobserved branch. Supply the expected scalar as the second argument to a payload predicate. A different tag makes that predicate false.

## Consume the approved result

An outcome export uses contract schema 2 and carries `outcomes.mjs` alongside `index.mjs`, `runner` and `contract.json`. Keep these together on the target OS and architecture. Existing scalar bundles retain schema 1. The source library returns the native Blood type. The CLI's TypeScript `call` function returns `Outcome[]` so callers must handle all possible shapes.

```js
import { port } from "./.ports/postage-client/index.mjs";
const result = port(30001, false);
if ("err" in result) console.error(result.err);
else console.log(result.ok);
```

Test for the tag explicitly. A successful zero and an empty error string both evaluate as false in JavaScript.
