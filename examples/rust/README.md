# Port a Rust postage quote

Start here for scalar returns. Continue with [a fallible quote](../../docs/rust-results.md#try-a-fallible-postage-quote) for tagged failure reasons and [stock reservations](../../docs/rust-results.md#keep-the-first-error) for `?`, `ok_or`, `unwrap_or` and exhaustive matches.

The public entry point takes a borrowed region, a signed weight and a membership flag. A private helper uses ordered string patterns. The weight bands use inclusive ranges. Compare 500 with 501 grams and 1,000 with 1,001 grams. Treat the fallback region and a nonpositive weight as separate cases.

Use the Node CLI, Blood 0.0.19, Clang 16+ and a working `rustc`. Run from the repository root.

```sh
blood-anything plan examples/rust/quote.rs
blood-anything convert examples/rust/quote.rs quote .ports/quote \
  --cases examples/rust/cases.json --tests examples/rust/tests.blood \
  --props examples/rust/properties.json --seed 31 --count 50
blood-anything call .ports/quote examples/rust/cases.json
blood-anything library .ports/quote .ports/postage --name postage
```

The six recorded calls return `[350,350,600,800,0,850]` in order. This run also checks 50 fresh calls, 50 nearby calls, two native tests and three sampled properties. The library command builds an independent Blood consumer and replays all 106 calls through `postage.port`.

The observer compiles a temporary module using Rust 2021 and checked arithmetic. Cargo, Python and external crates play no part in this example. A separately deployed Cargo build can differ in its feature flags, overflow settings or environment. Make those choices explicit before substituting a production function.
