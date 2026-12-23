import { qualifies } from "./benefits.mts";
import { fee } from "./fees.mjs";

const [account = "", coupon = ""] = process.argv.slice(2);
process.stdout.write(String(fee(coupon, qualifies(account))) + "\n");
