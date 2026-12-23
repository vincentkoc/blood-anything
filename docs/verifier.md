# How to challenge a Blood verdict

The most useful takeaway from [Mojo Anything's review of Rust Anything](https://github.com/msaelices/mojo-anything/blob/184783ed0e8ab4e558b363d2acf80b2347a5aada/docs/lessons-from-rust-anything.md) is to test which fault a verifier catches. A broken toolchain can reject every candidate, including the good one. That proves very little about the comparison.

## Acceptance scenarios

Use a known good port and an intentionally changed implementation under identical conditions. A regression test should check the precise failure reason and preserve the original fixtures.

| Risk | Negative control | Success criterion |
| --- | --- | --- |
| Overfitting | A port that only handles recorded values | Recorded calls match and a held-out call fails. |
| Bad boundary | A strict comparison at an inclusive cut point | The exact threshold appears in a counterexample. |
| Encoding | Count bytes for JS string length | A multibyte case distinguishes the two functions. |
| Suppressed work | Exit zero with no results, drop a row, repeat another row | No successful comparison. Require one result per requested call in order. |
| Runtime error | Throw, panic, hang, crash or emit malformed data | Stop with a diagnostic. No accepted exception or skipped input. |
| Side effects | Write to a stream, mutate a Ruby string, depend on a counter | Reject unsupported effects and order-dependent answers. Keep non-observable side effects outside the contract. |
| Stale source | Edit an imported helper without changing its importer | Require a fresh recording for a changed file in the tracked dependency set. |
| Stale port | Edit the source, native tests or executable after approval | Refuse a stale call, switch or export. |
| Weakening | Remove a rule, test, input or metadata file | Preserve the stronger contract or require explicit review before starting over. |
| Interrupted build | Leave a previous executable beside an incomplete gate | A consumer must require the current passing receipt. |
| Misleading benchmark | Change the result or compare a parallel run with a serial one | Discard mismatches. State the driver, transport, concurrency and startup included. |
| Inflated application claim | Check a pure function but omit a command or route | Require its own observed app contract. List unchecked side effects. |
| Hollow skill success | Produce a port that compiles but ignores its inputs | Challenge the result from an independent consumer, then deliberately break the implementation and require failure. |

This table defines review targets. See [the delivery checklist](parity.md) for remaining work. A digest can detect drift, but a party able to rewrite both evidence and verifier is outside the trust model. Work on trusted projects and keep captured data private.

## Deliberate limits

The portable scalar contract rejects lossy values, non-integral numbers, mutable objects and unsupported exceptions. A clean exit and a successful compile are insufficient to accept a port. Preserve those limits when extending a driver. For a future exception contract, distinguish the original exception class from driver errors and native crashes. For a future collection contract, observe post-call arguments and aliasing before admitting mutable inputs. No benchmark should be used as a correctness check.
