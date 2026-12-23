import assert from "node:assert/strict";
import { shipping } from "./pricing.mjs";

assert.equal(shipping(4999, false), 795);
assert.equal(shipping(7500, false), 0);
assert.equal(shipping(0, true), 0);
