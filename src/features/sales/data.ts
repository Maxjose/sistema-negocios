import "server-only";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ReceiptBusiness, Sale } from "@/features/sales/types";
import { salesPeriodUtcBounds } from "@/features/reports/period";

async function client() {
  await requireRole("owner");
  return createClient();
}

export async function getSales(from?: string, to?: string, timeZone?: string): Promise<Sale[]> {
  const supabase = await client();
  let query = supabase
    .from("sales")
    .select("id, sale_number, sold_at, total, total_cost, gross_profit, discount, payment_method_name, status, note, void_reason, voided_at")
    .order("sold_at", { ascending: false });
  if (from && to && timeZone) {
    const bounds = salesPeriodUtcBounds(from, to, timeZone);
    query = query.gte("sold_at", bounds.from).lt("sold_at", bounds.until);
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as Sale[];
}

export async function getSalesBusinessContext() {
  const supabase = await client();
  const { data, error } = await supabase
    .from("businesses")
    .select("currency_code, timezone")
    .single();
  if (error) throw new Error(error.message);
  return data as { currency_code: string; timezone: string };
}

export async function getSale(id: string): Promise<Sale | null> {
  const supabase = await client();
  const { data, error } = await supabase
    .from("sales")
    .select("id, sale_number, sold_at, subtotal, total, total_cost, gross_profit, discount, payment_method_name, customer_name, customers(phone), status, note, void_reason, voided_at, sale_items(id, product_name, product_sku, quantity, sale_unit, unit_cost, unit_price, subtotal, gross_profit), sale_payments(id, payment_method_name, amount), sale_exchange_rates(id, base_currency, quote_currency, rate, rounding_increment, rounding_strategy, source, effective_date)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as unknown as Sale | null;
}

export async function getReceiptBusiness(): Promise<ReceiptBusiness> {
  const supabase = await client();
  const { data, error } = await supabase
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
