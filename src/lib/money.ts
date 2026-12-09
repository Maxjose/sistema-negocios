export function formatMoney(
  amount: number,
  currency = "USD",
  locale = "es-VE",
) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatUnitPrice(amount: number | string, currency: string) {
  return new Intl.NumberFormat("es-VE", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(amount as number | `${number}`);
}
