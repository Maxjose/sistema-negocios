import "server-only";
import { cache } from "react";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { PricingConfig } from "./types";

export const getPricingConfig = cache(async (): Promise<PricingConfig> => {
  const profile = await requireRole("owner");
  const supabase = await createClient();
  const [business, products] = await Promise.all([
    supabase.from("businesses").select("global_markup_percent, currency_code").eq("id", profile.business_id!).single(),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("business_id", profile.business_id!).eq("pricing_mode", "global"),
  ]);
  if (business.error || products.error) throw new Error(business.error?.message ?? products.error?.message);
  return { globalMarkupPercent: business.data.global_markup_percent === null ? null : Number(business.data.global_markup_percent), currencyCode: business.data.currency_code, linkedProducts: products.count ?? 0 };
});
