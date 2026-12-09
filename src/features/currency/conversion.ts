import { decimalUnits } from "@/lib/decimal";
import { fractionalMeasure, type SaleUnit } from "@/features/catalog/measurement";
import type { CurrencyDisplayConfig, RoundingStrategy } from "@/features/currency/types";

type ConversionRate = { currency: string; rate: number; increment: number };
type ConversionLine = { unitPrice: number | string; quantity: number; saleUnit: SaleUnit; subtotal: number };

const rateScale = BigInt(100_000_000);
const adjustmentScale = BigInt(1_000_000);

export function effectiveRate(input: {
  automaticRate: number | null;
  manualRate: number | null;
  mode: "automatic" | "manual";
  adjustmentPercent: number;
}) {
  const base = input.mode === "manual" ? input.manualRate : input.automaticRate;
  if (base === null || !Number.isFinite(base) || base <= 0) return null;
  if (input.mode === "manual") return base;
  const adjusted = decimalUnits(base, 8) * (adjustmentScale + decimalUnits(input.adjustmentPercent, 4));
  return Number((adjusted + adjustmentScale / BigInt(2)) / adjustmentScale) / Number(rateScale);
}

export function roundConverted(amount: number, rate: number, increment: number) {
  if (!Number.isFinite(amount) || !Number.isFinite(rate) || !Number.isFinite(increment) || increment <= 0) return 0;
  return Math.round((amount * rate) / increment) * increment;
}

export function activeConversionRates(config: CurrencyDisplayConfig): ConversionRate[] {
  if (!config.enabled || config.baseCurrency !== "USD") return [];
  return config.currencies.flatMap((currency) => currency.is_enabled && currency.effective_rate
    ? [{ currency: currency.currency_code, rate: currency.effective_rate, increment: currency.rounding_increment }]
    : []);
}

// Work in decimal units and increments so binary decimal errors cannot add a
// full rounding increment to an amount that is already an exact multiple.
function ceilIncrements(amount: number | string, rate: ConversionRate, decimalPlaces = 2) {
  const numerator = decimalUnits(amount, decimalPlaces) * decimalUnits(rate.rate, 8);
  const denominator = decimalUnits(rate.increment, 2) * rateScale * BigInt(10 ** (decimalPlaces - 2));
  return (numerator + denominator - BigInt(1)) / denominator;
}

function incrementsToAmount(steps: bigint, rate: ConversionRate) {
  return Number(steps * decimalUnits(rate.increment, 2)) / 100;
}

export function convertUnitAmount(amount: number | string, rate: ConversionRate) {
  return rate.currency === "VES"
    ? incrementsToAmount(ceilIncrements(amount, rate, 4), rate)
    : roundConverted(Number(amount), rate.rate, rate.increment);
}

function lineIncrements(line: ConversionLine, rate: ConversionRate) {
  return fractionalMeasure(line.saleUnit)
    ? ceilIncrements(line.subtotal, rate)
    : ceilIncrements(line.unitPrice, rate, 4) * BigInt(line.quantity);
}

export function convertLineAmount(line: ConversionLine, rate: ConversionRate) {
  return rate.currency === "VES"
    ? incrementsToAmount(lineIncrements(line, rate), rate)
    : roundConverted(line.subtotal, rate.rate, rate.increment);
}

export function convertSaleEquivalent(
  sale: { total: number; discount: number; lines: ConversionLine[] },
  rate: ConversionRate,
  strategy: RoundingStrategy,
) {
  if (strategy === "total_nearest") return roundConverted(sale.total, rate.rate, rate.increment);
  if (sale.total <= 0) return 0;
  const steps = sale.lines.reduce((sum, line) => sum + lineIncrements(line, rate), BigInt(0))
    - ceilIncrements(sale.discount, rate);
  return incrementsToAmount(steps > BigInt(0) ? steps : BigInt(0), rate);
}

export function formatCurrencyAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("es-VE", {
    style: "currency",
    currency,
    minimumFractionDigits: currency === "COP" ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
