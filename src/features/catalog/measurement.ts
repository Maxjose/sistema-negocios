import { decimalUnits } from "@/lib/decimal";

export const saleUnits = ["unit", "weight", "liter"] as const;
export type SaleUnit = (typeof saleUnits)[number];

const measures = {
  weight: { small: "g", large: "kg", priceName: "kilo", label: "Peso", invalidQuantity: "Usa gramos enteros o kilos con hasta tres decimales." },
  liter: { small: "ml", large: "L", priceName: "litro", label: "Volumen", invalidQuantity: "Usa mililitros enteros o litros con hasta tres decimales." },
} as const;

export function fractionalMeasure(unit?: SaleUnit) {
  return unit && unit !== "unit" ? measures[unit] : undefined;
}

type MeasureUnit = "g" | "kg" | "ml" | "L";

// Store fractional quantities as whole grams or milliliters.
export function quantityFromInput(value: number, unit: SaleUnit, inputUnit?: MeasureUnit) {
  const measure = fractionalMeasure(unit);
  const quantity = measure && inputUnit !== measure.small ? value * 1000 : value;
  if (!Number.isFinite(quantity) || quantity < 0 || Math.abs(quantity - Math.round(quantity)) > 0.000001 || quantity > 2_147_483_647) {
    throw new Error(measure?.invalidQuantity ?? "Usa una cantidad entera válida.");
  }
  return Math.round(quantity);
}

export function displayQuantity(quantity: number, unit?: SaleUnit) {
  return fractionalMeasure(unit) ? quantity / 1000 : quantity;
}

export function formatQuantity(quantity: number, unit?: SaleUnit) {
  const measure = fractionalMeasure(unit);
  if (measure && Math.abs(quantity) < 1000) return `${quantity} ${measure.small}`;
  const value = displayQuantity(quantity, unit).toLocaleString("es-VE", { maximumFractionDigits: 3 });
  return `${value} ${measure?.large ?? "unid."}`;
}

export function unitPriceSuffix(unit: SaleUnit) {
  const measure = fractionalMeasure(unit);
  return measure ? ` / ${measure.large}` : "";
}

export function lineAmountCents(price: number | string, quantity: number, unit?: SaleUnit) {
  const divisor = BigInt(fractionalMeasure(unit) ? 100_000 : 100);
  const amount = decimalUnits(price, 4) * BigInt(quantity);
  return (amount + divisor / BigInt(2)) / divisor;
}

export function lineAmount(price: number | string, quantity: number, unit?: SaleUnit) {
  return Number(lineAmountCents(price, quantity, unit)) / 100;
}

export function formatProductCost(value: string | number) {
  const text = String(value);
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}
