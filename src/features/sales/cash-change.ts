import { convertUnitAmount, formatCurrencyAmount, roundConverted } from "@/features/currency/conversion";
import { formatMoney } from "@/lib/money";

export type CashRate = {
  currency: string;
  rate: number;
  increment: number;
};

export type ResolvedCashPayment = {
  cashCurrency: string;
  isSecondaryCurrency: boolean;
  rateAvailable: boolean;
  due: number;
  dueCents: number;
  received: number | undefined;
  receivedCents: number;
  differenceCents: number;
  change: number;
  shortfall: number;
  baseChangeReference: number | null;
  changeEquivalents: Array<{ currency: string; amount: number }>;
  valid: boolean;
};

const toCents = (value: number) => Math.round(value * 100);

export function formatCashAmount(amount: number, currency: string, baseCurrency: string) {
  return currency === baseCurrency ? formatMoney(amount, baseCurrency) : formatCurrencyAmount(amount, currency);
}

export function resolveCashPayment(input: {
  baseCurrency: string;
  methodCurrency?: string | null;
  netCents: number;
  isSinglePayment: boolean;
  rates: readonly CashRate[];
  saleEquivalents: ReadonlyArray<{ currency: string; amount: number }>;
  rawReceived?: string;
}): ResolvedCashPayment {
  const cashCurrency = input.methodCurrency || input.baseCurrency;
  const isSecondaryCurrency = cashCurrency !== input.baseCurrency;
  const trimmed = input.rawReceived?.trim() ?? "";
  const parsedReceived = trimmed.length > 0 ? Number(trimmed) : undefined;
  const validReceivedNumber =
    parsedReceived === undefined ||
    (Number.isFinite(parsedReceived) &&
      parsedReceived > 0 &&
      parsedReceived < 1_000_000_000_000 &&
      Math.abs(Math.round(parsedReceived * 100) - parsedReceived * 100) < 1e-6);

  if (!isSecondaryCurrency) {
    const dueCents = input.netCents;
    const due = dueCents / 100;
    const receivedCents =
      parsedReceived === undefined || !Number.isFinite(parsedReceived) ? dueCents : toCents(parsedReceived);
    const differenceCents = receivedCents - dueCents;
    const change = differenceCents > 0 ? differenceCents / 100 : 0;
    const shortfall = differenceCents < 0 ? -differenceCents / 100 : 0;
    const changeEquivalents =
      change > 0
        ? input.rates
            .map((rate) => ({
              currency: rate.currency,
              amount: roundConverted(change, rate.rate, rate.increment),
            }))
            .filter((entry) => entry.amount > 0)
        : [];
    const valid =
      input.netCents > 0 &&
      input.netCents < 100_000_000_000_000 &&
      validReceivedNumber &&
      (parsedReceived === undefined || receivedCents >= dueCents);

    return {
      cashCurrency,
      isSecondaryCurrency: false,
      rateAvailable: true,
      due,
      dueCents,
      received: parsedReceived,
      receivedCents,
      differenceCents,
      change,
      shortfall,
      baseChangeReference: null,
      changeEquivalents,
      valid,
    };
  }

  const rate = input.rates.find((entry) => entry.currency === cashCurrency);
  if (!rate) {
    return {
      cashCurrency,
      isSecondaryCurrency: true,
      rateAvailable: false,
      due: 0,
      dueCents: 0,
      received: parsedReceived,
      receivedCents: 0,
      differenceCents: 0,
      change: 0,
      shortfall: 0,
      baseChangeReference: null,
      changeEquivalents: [],
      valid: false,
    };
  }

  const rawDue =
    input.netCents <= 0
      ? 0
      : input.isSinglePayment
        ? (input.saleEquivalents.find((entry) => entry.currency === cashCurrency)?.amount ?? 0)
        : cashCurrency === "VES"
          ? convertUnitAmount((input.netCents / 100).toFixed(2), rate)
          : roundConverted(input.netCents / 100, rate.rate, rate.increment);

  const due = Math.round(rawDue * 100) / 100;
  const dueCents = toCents(due);
  const receivedCents =
    parsedReceived === undefined || !Number.isFinite(parsedReceived) ? dueCents : toCents(parsedReceived);
  const differenceCents = receivedCents - dueCents;
  const change = differenceCents > 0 ? differenceCents / 100 : 0;
  const shortfall = differenceCents < 0 ? -differenceCents / 100 : 0;
  const baseChangeReference = change > 0 && rate.rate > 0 ? Math.round((change / rate.rate) * 100) / 100 : null;
  const valid =
    input.netCents > 0 &&
    input.netCents < 100_000_000_000_000 &&
    dueCents > 0 &&
    dueCents < 100_000_000_000_000 &&
    validReceivedNumber &&
    (parsedReceived === undefined || receivedCents >= dueCents);

  return {
    cashCurrency,
    isSecondaryCurrency: true,
    rateAvailable: true,
    due,
    dueCents,
    received: parsedReceived,
    receivedCents,
    differenceCents,
    change,
    shortfall,
    baseChangeReference,
    changeEquivalents: [],
    valid,
  };
}
