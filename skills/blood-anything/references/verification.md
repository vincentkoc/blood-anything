# Check the verifier and diagnose a port

Use these commands with a Node CLI workspace. Commands that replay code require a trusted source, implementation and toolchain.

## Calibrate

- Run `blood-anything selftest` when setting up a new machine or diagnosing a suspicious pass. It exercises a correct implementation, planted faults and a repaired implementation. `--all` requires the supported source runtimes.
- Run `blood-anything verifier --json` to identify the installed checks and grammars. Recheck an approval if the verifier changes.
- Run `blood-anything canary DIR` on an approved port. The correct answers must match, and every deliberately changed answer must be rejected.

## Challenge

1. Review `coverage DIR` and `confidence DIR`. Look for constant outputs, missing branches, boundary conditions, input restrictions and unresolved dependencies.
2. Put additional real calls in a private JSON file. Run `blood-anything challenge DIR EXTRA.json --json`. A failure revokes approval. The first mismatching input becomes a regression even if a subsequent gate uses a new seed. Preserve the original recording.
3. On a return-value mismatch run `blood-anything shrink DIR --budget 128 --json` **before** editing the port. Report a smaller reproducer if one was found. A budget limit is not a minimality guarantee. Fix the implementation, rerun the original seed and count, then try another seed.
4. For an approved port, run `blood-anything mutate DIR --limit 8 --json`. Distinguish variants caught by recordings from those only caught by additional cases. A surviving edit might be equivalent. Inconclusive means the variant failed to build or run. Neither result counts as a detection. Review uncovered behavior and test a new case.
5. For a shareable result use `blood-anything report DIR --markdown NEW.md --junit NEW.xml`. Check the exit code. Never attach raw workspace files, test inputs, source paths, compiler stderr or full gate JSON without reviewing their contents and authorization first.

A strong result combines verified source behavior, meaningful test coverage and a reviewed implementation. Do not describe sampled comparison as a proof. Preserve the distinction between passed function checks, a checked app contract and an actual deployment.
