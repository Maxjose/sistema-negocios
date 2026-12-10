import "server-only";
import { requireBusinessMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ReceiptBusiness, Sale } from "@/features/sales/types";
import { salesPeriodUtcBounds } from "@/features/reports/period";
import { getSellerSales, getSellerBusinessContext } from "@/features/team/seller-data";

async function client() {
  await requireBusinessMember();
  return createClient();
}

export async function getSales(from?: string, to?: string, timeZone?: string, sellerId?: string): Promise<Sale[]> {
  const profile = await requireBusinessMember();
  if (profile.role === "seller") {
    const bounds = from && to && timeZone ? salesPeriodUtcBounds(from, to, timeZone) : undefined;
    return getSellerSales(bounds?.from, bounds?.until);
  }
  const supabase = await client();
  let query = supabase
    .from("sales")
    .select("id, sale_number, sold_at, total, total_cost, gross_profit, discount, payment_method_name, status, note, void_reason, voided_at, created_by, seller:profiles!sales_created_by_fkey(full_name)")
    .order("sold_at", { ascending: false });
  if (from && to && timeZone) {
    const bounds = salesPeriodUtcBounds(from, to, timeZone);
    query = query.gte("sold_at", bounds.from).lt("sold_at", bounds.until);
  }
  if (sellerId) query = query.eq("created_by", sellerId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map(sale => ({ ...sale, seller_name: (Array.isArray(sale.seller) ? sale.seller[0] : sale.seller)?.full_name ?? "Usuario" })) as unknown as Sale[];
}

export async function getSalesBusinessContext() {
  const profile = await requireBusinessMember();
  if (profile.role === "seller") return getSellerBusinessContext();
  const supabase = await client();
  const { data, error } = await supabase
    .from("businesses")
    .select("currency_code, timezone")
    .single();
  if (error) throw new Error(error.message);
  return data as { currency_code: string; timezone: string };
}

export async function getSale(id: string): Promise<Sale | null> {
  const profile = await requireBusinessMember();
  if (profile.role === "seller") return (await getSellerSales(undefined, undefined, id))[0] ?? null;
  const supabase = await client();
  const { data, error } = await supabase
    .from("sales")
    .select("id, sale_number, sold_at, subtotal, total, total_cost, gross_profit, discount, payment_method_name, customer_name, customers(phone), status, note, void_reason, voided_at, created_by, seller:profiles!sales_created_by_fkey(full_name), sale_items(id, product_name, product_sku, quantity, sale_unit, unit_cost, unit_price::text, subtotal, gross_profit, presentation_id, presentation_name, units_per_presentation), sale_payments(id, payment_method_name, amount, cash_due, cash_received, change_given, cash_currency), sale_exchange_rates(id, base_currency, quote_currency, rate, rounding_increment, source, effective_date, rounding_strategy)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { ...data, seller_name: (Array.isArray(data.seller) ? data.seller[0] : data.seller)?.full_name ?? "Usuario" } as unknown as Sale : null;
}

export async function getReceiptBusiness(): Promise<ReceiptBusiness> {
  const profile = await requireBusinessMember();
  const supabase = await client();
  const { data, error } = profile.role === "seller" ? { data: await getSellerBusinessContext(), error: null } : await supabase
    .from("businesses")
    .select("name, logo_path, currency_code, timezone, contact_email, contact_phone, address")
    .single();
  if (error) throw new Error(error.message);

  let logoUrl: string | null = null;
  if (data.logo_path) {
    const { data: signed } = await supabase.storage
      .from("business-assets")
      .createSignedUrl(data.logo_path, 3600);
    logoUrl = signed?.signedUrl ?? null;
  }

  return {
    name: data.name,
    logo_url: logoUrl,
    currency_code: data.currency_code,
    timezone: data.timezone,
    contact_email: data.contact_email,
    contact_phone: data.contact_phone,
    address: data.address,
  };
}
