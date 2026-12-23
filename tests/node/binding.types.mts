import {
  bind,
  call,
  type ShadowWarning,
  type Scalar,
  type Outcome,
} from "@vincentkoc/blood-anything";

type Shipping = (subtotal: number, member: boolean) => number;
const warnings: ShadowWarning[] = [];
const shipping = await bind<Shipping>(
  new URL("./pricing.mjs", import.meta.url),
  "shipping",
  "work",
  { onWarning: (code) => warnings.push(code) },
);
const fee: number = shipping(1, true);
const results: Outcome[] = call("work", [
  [1, false],
  [fee, true],
] as const);
for (const answer of results) {
  if (answer !== null && typeof answer === "object") {
    const value: Scalar = answer.ok !== undefined ? answer.ok : answer.err;
    void value;
  }
}
// @ts-expect-error A result carries exactly one tag.
const ambiguous: Outcome = { ok: true, err: 0 };
void ambiguous;
// @ts-expect-error An unknown workspace can return an optional or tagged value.
const unguarded: Scalar[] = call("unknown", [[1]]);
void unguarded;
// @ts-expect-error Incorrect arity.
shipping(10);
// @ts-expect-error No truthiness coercion.
shipping(10, "yes");
// @ts-expect-error The bridge never consumes object inputs.
call("work", [[{}]]);
// @ts-expect-error An asynchronous return value cannot cross this boundary.
await bind<() => Promise<string>>("fees.mts", "fee", "work");
