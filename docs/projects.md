# Move a small application to Blood

The [shop example](../examples/shop) has two function boundaries. TypeScript decides whether an account qualifies for free shipping. JavaScript computes the fee. The original CLI and the reviewed Blood entry point connect the same two functions. The packaged example needs Node 24+, Blood 0.0.19 and Clang 16+.

## Compare several projects

Run `blood-anything projects FOLDER --limit 10 --max-files 200 --json` on a parent directory before selecting a repository. Each visible immediate subdirectory gets a row. The CLI skips links and the same build and dependency directories as `plan`. It reads a bounded number of supported source files per row and never imports them. It does not require a Git checkout or language manifest.

Use `next_offset` with `--offset` until the value is null. `PARTIAL` means the file cap cut off a directory. `SKIPPED_FILES` flags unreadable or unparseable sources. `EMPTY` means the scan found no readable non-generated source. `UNREADABLE` means the directory itself could not be scanned. Keep these distinctions when comparing candidate counts. Check the full project before committing to a migration. An automatic draft still needs verification.

## Inspect before executing

```sh
blood-anything project examples/shop
blood-anything next examples/shop --json
blood-anything obligations examples/shop --json
blood-anything batch examples/shop/manifest.json --dry-run
```

`project` groups strongly connected files, then orders the groups with dependencies first. A cycle should be reviewed as one boundary. Computed and unresolved imports, unreadable files and exported values outside the scalar reader need separate review. The graph models local imports. It cannot infer the full runtime call graph or a deployment topology.

`obligations` distinguishes discovered functions, unsupported exports, unreadable sources and unresolved imports. It only counts a function as tested when one matching workspace has a current approval. Matching uses the source path and function name. Multiple possible workspaces are ambiguous. A file with no discovered functions may still contribute application behavior.

`next` suggests an argument vector. Inspect its reason before using it. A static inventory never runs sources. For a trusted Python or ESM workload, `blood-anything worth-it ROOT SCRIPT --limit 10` ranks observed functions by inclusive time. Inclusive costs overlap and their ceilings assume a zero-cost replacement.

## Convert the reviewed list

Read [the manifest](../examples/shop/manifest.json), the original functions and their cases before execution.

```sh
blood-anything batch examples/shop/manifest.json .ports/shop
blood-anything status .ports/shop
blood-anything obligations examples/shop --workspaces .ports/shop
blood-anything next examples/shop --workspaces .ports/shop
```

The manifest has `schema: 1` and a nonempty `units` array of up to 256 items. Each item requires a unique `id`, a `source` and a top-level `function`. All file paths are relative to the manifest. Supported options are `types`, `cases` or `from_tests`, `port`, `tests`, `props`, `int_range` as an inclusive integer pair, `seed` and `count`. For composition, choose lowercase Blood package names using letters, digits and underscores. Avoid `bin`, `runner`, `std`, `replay` and the name of the application.

For `from_tests`, pair Python with a Python workload, or JS and TypeScript with an ESM script. Inspect the [capture limits](rollout.md) before relying on a recording. The CLI validates the list before creating a directory. A narrower integer range appears beside each affected unit during preview, conversion and resume, and in `brief` and `status`. Check that all callers respect it. It executes only the listed units, in order. It records the selected seeds and input fingerprints in `manifest.lock.json`. Each unit gets its own directory and gate. `batch.json` tracks progress and errors. Keep all of this private.

A failed unit leaves the others available. Inspect `blood-anything brief .ports/shop/fees` and fix the implementation in that workspace. Then rerun the same manifest.

```sh
blood-anything batch examples/shop/manifest.json .ports/shop --resume
```

Resume reuses current approvals, checks repaired ports against the original seed and respects any stronger probe budget. Missing baselines, edited inputs, a changed dependency or a different seed lock require review. Start a new batch for changed sources or fixtures. The command never erases an existing unit to get past an error.

## Connect the packages

```sh
blood-anything compose .ports/shop examples/shop/checkout.blood .ports/checkout --name checkout
.ports/checkout/bin/checkout guest expired
.ports/checkout/bin/checkout '🙂🙂🙂🙂'
```

The [reviewed entry point](../examples/shop/checkout.blood) uses `benefits.port` and `fees.port`. Each library is independently rebuilt and compared on the precise approved sequence. The CLI then compiles a workspace containing both libraries and the entry package. The two commands print `795` and `0`. The emoji example tests an eight-unit UTF-16 threshold. Counting Unicode code points would change the answer.

`compose` returns `BUILT`. This establishes that the libraries passed their individual comparisons and the application builds. The CLI contract still needs checking.

## Verify and export the complete command

```sh
blood-anything app record examples/shop/commands.json .ports/shop-app
blood-anything app gate .ports/shop-app --package .ports/checkout
blood-anything app export .ports/shop-app .ports/shipping-release
blood-anything app replay .ports/shop-app --binary .ports/shipping-release/app
.ports/shipping-release/app guest FREESHIP
```

The application check rebuilds the workspace and compares all eight CLI fixtures with the original, including exact output bytes and exit status. Export copies only the passing host executable and its small contract. The executable runs without the sources, recordings, Node or the compiler. The tests in `scripts/smoke_node.mjs` remove the example sources and workspaces in a temporary project before verifying two final calls.

To [share the command with another account](apps.md#share-an-exported-app), export with `umask 022` and copy just `shipping-release` to an accessible location. Keep `.ports` private. Use `umask 077` for an owner-only export.

This checks observed behavior for those cases. No caller is switched and no application is deployed. For servers, see [HTTP contracts](apps.md#local-http).
