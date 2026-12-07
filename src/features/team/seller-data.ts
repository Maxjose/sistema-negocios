import "server-only";
import { cache } from "react";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { effectiveRate } from "@/features/currency/conversion";
import type { BusinessCurrency, CurrencyDisplayConfig, GlobalExchangeRate } from "@/features/currency/types";
import type { BusinessFeatures, PaymentMethod, PosProduct } from "@/features/catalog/types";
import type { SaleCustomer } from "@/features/customers/types";
import type { Sale } from "@/features/sales/types";
import type { AccentTheme } from "@/features/catalog/types";

export const getSellerBusinessContext = cache(async () => {
  await requireRole("seller");
  const { data, error } = await (await createClient()).rpc("seller_business_context");
  if (error || !data) throw new Error(error?.message ?? "Negocio no disponible.");
  return data as { name: string; currency_code: string; timezone: string; accent_theme: AccentTheme; logo_path: string | null; contact_email: string | null; contact_phone: string | null; address: string | null };
});

type SellerPosData = {
  products: PosProduct[]; methods: PaymentMethod[]; features: BusinessFeatures; customers: SaleCustomer[];
  currency: string; multicurrency: boolean;
  settings: Omit<BusinessCurrency, "automatic_rate" | "automatic_source" | "automatic_effective_date" | "automatic_status" | "effective_rate">[];
  rates: GlobalExchangeRate[];
};
export const getSellerPosData = cache(async () => {
  await requireRole("seller");
  const { data, error } = await (await createClient()).rpc("seller_pos_data");
  if (error) throw new Error(error.message);
  const raw = data as SellerPosData;
  const currencyConfig: CurrencyDisplayConfig = {
    baseCurrency: raw.currency, enabled: raw.multicurrency,
    currencies: raw.settings.map(setting => {
      const rate = raw.rates.find(rate => rate.base_currency === raw.currency && rate.quote_currency === setting.currency_code);
      const automaticRate = rate?.rate == null ? null : Number(rate.rate);
      const manualRate = setting.manual_rate == null ? null : Number(setting.manual_rate);
      return { ...setting, manual_rate: manualRate, adjustment_percent: Number(setting.adjustment_percent), rounding_increment: Number(setting.rounding_increment),
        automatic_rate: automaticRate, automatic_source: rate?.source ?? null, automatic_effective_date: rate?.effective_date ?? null, automatic_status: rate?.status ?? null,
        effective_rate: effectiveRate({ automaticRate, manualRate, mode: setting.rate_mode, adjustmentPercent: Number(setting.adjustment_percent) }) };
    }),
  };
  return { ...raw, currencyConfig };
});

export async function getSellerSales(from?: string, until?: string, saleId?: string): Promise<Sale[]> {
  await requireRole("seller");
  const { data, error } = await (await createClient()).rpc("seller_sales", { p_from: from ?? null, p_until: until ?? null, p_sale_id: saleId ?? null });
  if (error) throw new Error(error.message);
  return data as Sale[];
}
