export function shipping(subtotal: number, member: boolean): number {
  return member || subtotal >= 5000 ? 0 : 795;
}
