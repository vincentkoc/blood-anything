export function shipping(subtotal, member) {
  return member || subtotal >= 5000 ? 0 : 795;
}
