export function qualifies(account: string): boolean {
  return account.startsWith("VIP") || account.length >= 8;
}
