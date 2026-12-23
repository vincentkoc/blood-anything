export function fee(coupon, member) {
  return member || coupon === "FREESHIP" ? 0 : 795;
}
