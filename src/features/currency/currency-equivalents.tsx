import { activeConversionRates, convertUnitAmount, formatCurrencyAmount } from "@/features/currency/conversion";
import type { CurrencyDisplayConfig } from "@/features/currency/types";

type CurrencyEquivalentsProps = { className?: string } & (
  { values: { currency: string; amount: number }[] } |
  { amount: number | string; config: CurrencyDisplayConfig }
);

export function CurrencyEquivalents(props: CurrencyEquivalentsProps) {
  const { className = "" } = props;
  const values = "values" in props ? props.values : activeConversionRates(props.config)
    .map((rate) => ({ currency: rate.currency, amount: convertUnitAmount(props.amount, rate) }));
  if (values.length === 0) return null;

  return (
    <span className={`flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted ${className}`}>
      {values.map(({ currency, amount }) => <span key={currency}>{formatCurrencyAmount(amount, currency)}</span>)}
    </span>
  );
}
