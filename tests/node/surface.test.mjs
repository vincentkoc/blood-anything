import { test } from "node:test";
import assert from "node:assert/strict";
import { parseText } from "../../cli/syntax.mjs";
import { otherExports } from "../../cli/surface.mjs";

test("inventory preserves namespace and unsupported values without duplicating callable exports", async () => {
  const rows = await parseText(
    "typescript",
    [
      "export const a=1,b=(n:number):number=>n;",
      "export type T = number;",
      "export interface I {x:number}",
      "export {a as amount};",
      "export {foo as price} from './util.mts';",
      "export * from './other.mts';",
      "export default function price(n:number){return n;}",
      "export class Fee {}",
      "export async function named(){}",
    ].join("\n"),
    otherExports,
  );
  assert.deepEqual(
    rows.map((r) => r.name),
    ["a", "amount", "price", null, "default", "Fee"],
  );
  assert.deepEqual(
    rows.map((r) => r.line),
    [1, 4, 5, 6, 7, 8],
  );
});
test("Python classes, Go methods and Ruby modules need separate handling", async () => {
  const tests = [
    [
      "python",
      "__all__=['Bill']\nclass Bill:pass\ndef f(n):return n",
      ["__all__", "Bill"],
    ],
    [
      "go",
      "package fees\ntype Bill struct{}\nfunc (b Bill) Pay() int {return 1}\n",
      ["Bill", "Pay"],
    ],
    ["ruby", "module Fees\nend\ndef self.rate(n)\nn\nend", ["Fees", "rate"]],
  ];
  for (const [lang, code, names] of tests)
    assert.deepEqual(
      (await parseText(lang, code, otherExports)).map((e) => e.name),
      names,
    );
});
