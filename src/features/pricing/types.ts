export type PricingMode = "fixed" | "individual" | "global";
export type PricingConfig = { globalMarkupPercent: number | null; currencyCode: string; linkedProducts: number };
