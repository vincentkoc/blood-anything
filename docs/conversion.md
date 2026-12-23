# Translate a function

Start by asking which functions the converter can read. These commands do not import the project.

```sh
blood-anything plan examples
blood-anything plan examples/pricing.mjs --function shipping --types 'i64,bool->i64' --json
blood-anything bridge examples/pricing.mts shipping .ports/preview --draft
blood-anything brief .ports/preview
```

Inspect the generated `port.blood`, the input matrix and the source. Discovery skips hidden, generated and dependency trees. The plan includes skipped file errors in its JSON. Discovery for languages other than Python is approximate. Always confirm the actual export and its callers.

| Decision | What to do |
| --- | --- |
| `automatic` | Review the generated code and run `convert` or record and gate the preview. |
| `needs_types` | Supply `--types`, use `convert --cases FILE` or capture a Python workload. |
| `needs_parser` | Install the `convert` extra or supply a reviewed implementation. |
| `manual` | Read the diagnostic. For a supported boundary use `bridge` without `--draft` and write `port.blood`. |
| `outside_contract` | Inspect the risk. Split off a pure function or use whole-program fixtures. |
| `unreadable` | Resolve the source or parser error before starting a migration. |

For a preview, continue with `blood-anything record .ports/preview` and `blood-anything gate .ports/preview`. For a direct conversion, use a new destination.

```sh
blood-anything convert examples/pricing.mjs shipping .ports/js \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
blood-anything brief .ports/js --json
blood-anything library .ports/js packages/fees --name fees
```

## How much is automatic?

The Node CLI reads all five languages with bundled Tree-sitter grammars. The Python SDK uses the Python AST and optional Tree-sitter grammars for the other languages. It lowers supported syntax into a common statement tree, checks scalar types and emits Blood. It only visits the requested function and supported local helpers.

- Shared forms include scalar literals, arguments, straight-line local bindings, explicit returns, guards, returning branches, conditionals, comparisons, boolean operators, addition, subtraction, multiplication and string concatenation.
- Python adds annotated nonrecursive helpers from the same file, chained comparisons, `abs`, two-argument `min` and `max`, string membership, prefix and suffix tests, literal replacement and length. Python floor division and modulo with nonzero literal divisors retain negative operand behavior.
- JavaScript and TypeScript support named exported functions and arrow functions, simple local declarations, `Math.min`, `Math.max`, `Math.abs`, string length, `startsWith`, `endsWith` and `includes`. Check that numeric inputs really are integers and avoid coercions.
- Ruby supports simple top-level methods, implicit final results, postfix return guards, string length and predicates, and integer floor division or modulo by a nonzero literal.
- Go supports simple single-file functions, short declarations, selected `strings` helpers, byte length and integer division or remainder by a nonzero literal.

Loops, dynamic dispatch, exceptions, complex scopes, unsupported calls and side effects need review. Unsupported syntax can still have a precise scalar boundary. For example, [the HTML port](../examples/escape) translates Python's standard-library behavior by hand. A static translation can be wrong when a name is rebound or intermediate arithmetic differs.

## What a pass means

String length varies by source. For `"a🙂"` Python and Ruby count two code points, JavaScript and TypeScript count three UTF-16 code units, and Go counts five UTF-8 bytes. Check multibyte examples near each length threshold.

The integer wire domain is signed 32-bit even though Blood uses `i64`. Where the source contract already limits all integer inputs, set `--int-range LOW HIGH` when creating the workspace. Inspect intermediate overflow, JavaScript precision and fixed-width Go arithmetic separately. Unsupported results, exceptions and out-of-domain values block approval.

`brief DIR --json` gives a local next step without printing the recorded calls. A failed differential check should lead to a focused regression test and the same seed and count, then a fresh seed. `confidence DIR` verifies current artifacts and reports missing evidence. See [the gate](gate.md) and [delivery](rollout.md).
