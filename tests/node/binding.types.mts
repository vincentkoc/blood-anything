import { bind, call, type ShadowWarning, type Scalar } from "blood-anything";

type Shipping = (subtotal: number, member: boolean) => number;
const warnings: ShadowWarning[] = [];
const shipping = await bind<Shipping>(
  new URL("./pricing.mjs", import.meta.url),
  "shipping",
  "work",
  { onWarning: (code) => warnings.push(code) },
);
const fee: number = shipping(1, true);
const results: Scalar[] = call("work", [
  [1, false],
  [fee, true],
] as const);
void results;
// @ts-expect-error Incorrect arity.
shipping(10);
// @ts-expect-error No truthiness coercion.
shipping(10, "yes");
// @ts-expect-error The bridge never consumes object inputs.
call("work", [[{}]]);
// @ts-expect-error An asynchronous return value cannot cross this boundary.
await bind<() => Promise<string>>("fees.mts", "fee", "work");
