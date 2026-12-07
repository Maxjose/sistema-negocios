// Preview only: PostgreSQL calculates the authoritative decimal price.
export const MAX_MARKUP_PERCENT = 10000;
export function markupPrice(cost: number, percent: number): number | null {
  if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(percent) || percent < 0 || percent > MAX_MARKUP_PERCENT) return null;
  const price = Math.round((cost * (1 + percent / 100) + Number.EPSILON) * 100) / 100;
  return price <= 999999999999.99 ? price : null;
}
