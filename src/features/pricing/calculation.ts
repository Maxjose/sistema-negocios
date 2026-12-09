import { decimalUnits, normalizeProductPrice } from "@/lib/decimal";

// Preview only: PostgreSQL calculates the authoritative decimal price.
export const MAX_MARKUP_PERCENT = 10000;
export function markupPrice(cost: number | string, percent: number): string | null {
  const normalizedCost = normalizeProductPrice(String(cost).trim());
  if (normalizedCost === null || !Number.isFinite(percent) || percent < 0 || percent > MAX_MARKUP_PERCENT) return null;
  const scale = BigInt(10_000);
  const withMargin = decimalUnits(normalizedCost, 4) * (scale + decimalUnits(percent, 2));
  const price = ((withMargin + scale / BigInt(2)) / scale).toString().padStart(5, "0");
  if (price.length > 16) return null;
  return price.slice(0, -4) + "." + price.slice(-4);
}
