# Changelog

## 0.1.0

Initial release preparation. Registry publication and a stable Homebrew formula are pending. Use the documented Git install or HEAD formula.

- Discover and convert supported Python, JavaScript, TypeScript, Ruby, Go and Rust functions to Blood. Compare original and native results, including Rust `Option` and `Result` returns.
- Challenge ports with recorded, fresh and nearby samples, native tests, predicates and planted faults. Export libraries and independent clients after verification; passing samples are not a correctness proof.
- Compare CLI and local HTTP applications, preserve counterexamples, and inspect explicit routing, shadow and rollback states.
- Package a Node 24+ CLI, typed JavaScript bindings, six offline parsers, executable examples and a project-local agent skill. Homebrew bundles the pinned Blood 0.0.19 compiler and standard library.
- License the project under MIT and use `@vincentkoc/blood-anything` as the intended npm identity. The executable remains `blood-anything`.
- Preserve versioned LLVM linkers in the installed CLI smoke test while keeping Python and unrelated host tools off its isolated PATH.
- Resolve stored source, workload and application references from the physical workspace directory so symlinked project paths work across recording, native calls and grading.
- Match workload facade hooks to Node's physical module URLs so imports through symlinked paths retain capture and profiling without changing the original module's exports or URL.
- Install Homebrew's optional formula test gems on fresh macOS CI runners before isolated formula verification.
- Pass and validate the harness's Node and npm directory explicitly across Homebrew's environment filtering, with a tools-only preflight before the native suites.
