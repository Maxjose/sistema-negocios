import "server-only";

import { cache } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { resolvePeriod } from "@/features/reports/period";
import type { SaleUnit } from "@/features/catalog/measurement";
import { supplierListSize, type Payable, type Purchase, type Supplier, type SupplierOption, type SupplierProduct } from "./types";

export const getSuppliersContext = cache(async () => {
  const profile = await requireRole("owner");
  const supabase = await createClient();
  const { data, error } = await supabase.from("businesses")
    .select("enable_suppliers, currency_code, timezone, use_stock").eq("id", profile.business_id!).single();
  if (error) throw new Error(error.message);
  if (!data.enable_suppliers) notFound();
  const today = resolvePeriod({ period: "today" }, { timeZone: data.timezone }).to;
  return { supabase, today, currency: data.currency_code as string, timeZone: data.timezone as string, useStock: Boolean(data.use_stock) };
});

const supplierFields = "id, name, is_active, contact_name, tax_id, phone, email, address, notes";
const purchaseFields = "id, invoice_number, purchased_on, payment_type, notes, currency_code, total::text, suppliers(id, name)";
const payableFields = `id, due_date, total::text, balance::text, purchases!inner(${purchaseFields})`;

const batchSize = 500;

async function readAll<T>(
  load: (start: number, end: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; ; start += batchSize) {
    const { data, error } = await load(start, start + batchSize - 1);
    if (error || !data) throw new Error(error?.message ?? "No se pudieron cargar los registros.");
    rows.push(...data as T[]);
    if (data.length < batchSize) return rows;
  }
}

export const getSupplierOptions = cache(async (): Promise<SupplierOption[]> => {
  const { supabase } = await getSuppliersContext();
  return readAll((start, end) =>
    supabase.from("suppliers").select("id, name, is_active").order("name").order("id").range(start, end));
});

export async function getSuppliers() {
  const { supabase } = await getSuppliersContext();
  return readAll<Supplier>((start, end) =>
    supabase.from("suppliers").select(supplierFields).order("name").order("id").range(start, end));
}

export async function getSupplier(id: string) {
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase } = await getSuppliersContext();
  const { data, error } = await supabase.from("suppliers").select(supplierFields).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  return data as Supplier;
}

export async function getSupplierProducts(
  supplierId?: string, assignedOnly = false,
) {
  const { supabase } = await getSuppliersContext();
  return readAll<SupplierProduct>((start, end) => {
    let query = supabase.from("products")
      .select("id, name, sku, supplier_id, sale_unit, cost_price::text, stock_quantity, low_stock_threshold")
      .eq("is_active", true).order("name").order("id").range(start, end);
    if (supplierId) query = query.eq("supplier_id", supplierId);
    else if (assignedOnly) query = query.not("supplier_id", "is", null);
    return query;
  });
}

export async function getSupplierLinkedProductCount(id: string) {
  const { supabase } = await getSuppliersContext();
  const { count, error } = await supabase.from("products").select("id", { count: "exact", head: true }).eq("supplier_id", id);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function getPurchases(supplierId: string | undefined, page: number) {
  const { supabase } = await getSuppliersContext();
  const start = (page - 1) * supplierListSize;
  let query = supabase.from("purchases").select(purchaseFields, { count: "exact" })
    .order("purchased_on", { ascending: false }).order("id", { ascending: false })
    .range(start, start + supplierListSize - 1);
  if (supplierId) query = query.eq("supplier_id", supplierId);
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  return { entries: data as unknown as Purchase[], count: count ?? 0 };
}

export async function getPurchase(id: string) {
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase } = await getSuppliersContext();
  const { data, error } = await supabase.from("purchases")
    .select(`${purchaseFields}, purchase_items(id, product_name, sale_unit, quantity, unit_cost::text, subtotal::text), payables(id)`)
    .eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  return data as unknown as Purchase & {
    purchase_items: { id: string; product_name: string; sale_unit: SaleUnit; quantity: number; unit_cost: string; subtotal: string }[];
    payables: { id: string }[] | { id: string } | null;
  };
}

export type PayableStatus = "open" | "overdue" | "paid" | "all";

export async function getPayables(status: PayableStatus, supplierId: string | undefined, page: number) {
  const { supabase, today } = await getSuppliersContext();
  const start = (page - 1) * supplierListSize;
  let query = supabase.from("payables").select(payableFields, { count: "exact" })
    .order("due_date").order("id").range(start, start + supplierListSize - 1);
  if (status === "open" || status === "overdue") query = query.gt("balance", 0);
  if (status === "overdue") query = query.lt("due_date", today);
  if (status === "paid") query = query.eq("balance", 0);
  if (supplierId) query = query.eq("purchases.supplier_id", supplierId);
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  return { entries: data as unknown as Payable[], count: count ?? 0 };
}

export async function getPayable(id: string) {
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase } = await getSuppliersContext();
  const { data, error } = await supabase.from("payables")
    .select(`${payableFields}, payable_payments(id, amount::text, payment_method, notes, created_at)`)
    .eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  return data as unknown as Payable & {
    payable_payments: { id: string; amount: string; payment_method: string; notes: string | null; created_at: string }[];
  };
}
