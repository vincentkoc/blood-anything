---
name: blood-anything
description: Port one trusted function to Blood, compare its compiled behavior with the original, and prepare evidence for an explicit caller switch.
---

# Port a function to Blood

1. Run `blood-anything doctor` and `blood-anything analyze ROOT`. Select a synchronous, fixed-arity scalar function. Inspect its dependencies and edge conditions. Keep effects, exceptions and unsupported input domains in the original.
2. Run `blood-anything bridge SOURCE FUNCTION NEW_DIR`. Add `--types 'i64,bool->i64'` when annotations are missing. If the domain needs limits, agree on them before recording and use `--int-range LOW HIGH`. Never narrow a domain just to pass a test.
3. Review the generated cases. Include boundaries and both outcomes of every branch. Run `blood-anything record DIR`, or use `--from-tests SCRIPT` for a trusted Python workload. Keep inputs, answers and paths private.
4. Read `PORT.md` and implement `port.blood` faithfully. Preserve evaluation order, string behavior and boundary comparisons. Do not introduce effects, paste recorded answers into the port, call the original, or edit the baseline. Add focused tests in `port_tests.blood` under namespace `replay`.
5. Run `blood-anything diff DIR`. If requirements give a property, use `blood-anything props DIR RULES.json` to check and freeze it. Explain any false rule before changing the contract.
6. Run `blood-anything gate DIR --json`. Reproduce a mismatch with its seed and count. Fix the implementation and rerun both the failing seed and a new seed. Report the first counterexample if blocked. Never skip an unsupported probe.
7. Read `blood-anything confidence DIR`. Report the exact matched groups, constraints, tests and uncovered behavior. Use `bench` for paired batch costs when relevant. Keep caller routing and export unchanged unless requested. For an authorized Python switch, use a bound caller, shadow first, then enable and verify. Roll back with `blood-anything disable DIR`.
