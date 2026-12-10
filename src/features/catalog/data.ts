import "server-only";

import { requireRole } from "@/lib/auth/session";
import { readAll } from "@/lib/supabase/read-all";
import { createClient } from "@/lib/supabase/server";
import type {
  Category,
  PaymentMethod,
  Product,
  BusinessFeatures,
  AccentTheme,
} from "@/features/catalog/types";

async function ownerClient() {
  await requireRole("owner");
  return createClient();
}

export async function getBusinessAccent(): Promise<AccentTheme> {
  const supabase = await ownerClient();
  const { data, error } = await supabase.from("businesses").select("accent_theme").single();
  if (error) throw new Error(error.message);
  return data.accent_theme as AccentTheme;
}

export async function getBusinessCurrency(): Promise<string> {
  const supabase = await ownerClient();
  const { data, error } = await supabase.from("businesses").select("currency_code").single();
  if (error) throw new Error(error.message);
  return data.currency_code;
}

export async function getCategories(): Promise<Category[]> {
  const supabase = await ownerClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, description, is_active, display_order")
    .order("display_order")
    .order("name");
  if (error) throw new Error(error.message);
  return data as Category[];
}

export async function getPaymentMethods(): Promise<PaymentMethod[]> {
  const supabase = await ownerClient();
  const { data, error } = await supabase
    .from("payment_methods")
    .select("id, name, is_active, display_order, is_cash, cash_currency")
    .order("display_order")
    .order("name");
  if (error) throw new Error(error.message);
  return data as PaymentMethod[];
}

export async function getBusinessFeatures(): Promise<BusinessFeatures> {
  const supabase = await ownerClient();
  const { data, error } = await supabase
    .from("businesses")
    .select("use_stock, allow_discounts, allow_sale_notes, enable_customers, enable_credits, enable_suppliers, enable_stock_adjustments, enable_multicurrency, enable_barcode_scanner")
    .single();
  if (error) throw new Error(error.message);
  return data as BusinessFeatures;
}

export async function getActiveProductCount(): Promise<number> {
  const supabase = await ownerClient();
  const { count, error } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function getProducts({ all = false } = {}): Promise<Product[]> {
  const supabase = await ownerClient();
  const selectProducts = () => supabase
    .from("products")
    .select(
      "id, name, sku, description, image_path, cost_price::text, sale_price::text, sale_unit, pricing_mode, markup_percent, stock_quantity, low_stock_threshold, is_active, category_id, supplier_id, categories(name), created_at, updated_at, product_presentations(id, name, units_per_presentation, sale_price::text, barcode)",
    )
    .order("created_at", { ascending: false });
  if (all) {
    return readAll((start, end) => selectProducts().order("id").range(start, end));
  }
  const { data, error } = await selectProducts();
  if (error) throw new Error(error.message);
  return data as unknown as Product[];
}

export async function getProduct(id: string): Promise<Product | null> {
  const products = await getProducts();
  return products.find((product) => product.id === id) ?? null;
}

export async function getProductDeleteEligibility(productId: string) {
  const supabase = await ownerClient();
  const [sales, adjustments, purchases] = await Promise.all([
    supabase.from("sale_items").select("id", { count: "exact", head: true }).eq("product_id", productId),
    supabase.from("inventory_adjustments").select("id", { count: "exact", head: true }).eq("product_id", productId),
    supabase.from("purchase_items").select("id", { count: "exact", head: true }).eq("product_id", productId),
  ]);
  if (sales.error || adjustments.error || purchases.error) return null;
  return sales.count === 0 && adjustments.count === 0 && purchases.count === 0;
}

export async function getInventoryAdjustments(productId: string) {
  const supabase = await ownerClient();
  const { data, error } = await supabase
    .from("inventory_adjustments")
    .select("id, previous_quantity, new_quantity, difference, reason, created_at")
    .eq("product_id", productId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return data;
}
