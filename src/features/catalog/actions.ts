"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireRole } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { AccentTheme } from "@/features/catalog/types";
import { quantityFromInput, saleUnits } from "@/features/catalog/measurement";
import { productCostSchema, salePriceSchema } from "@/features/catalog/product-cost";
import { getProductDeleteEligibility } from "@/features/catalog/data";

export type CatalogState = { error?: string; success?: string };
const accentSchema = z.enum(["default", "emerald", "blue", "violet", "rose", "amber", "cyan"]);

export async function setBusinessAccent(accent: AccentTheme) {
  await requireRole("owner");
  const parsed = accentSchema.safeParse(accent);
  if (!parsed.success) throw new Error("Color de acento inválido.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_business_accent", { p_accent_theme: parsed.data });
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

async function context() {
  const profile = await requireRole("owner");
  if (!profile.business_id) throw new Error("Owner has no business.");
  return {
    profile,
    businessId: profile.business_id,
    supabase: await createClient(),
  };
}

async function audit(input: {
  action: string;
  type: string;
  id: string;
  businessId: string;
  actorId: string;
  before?: unknown;
  after?: unknown;
}) {
  const admin = createAdminClient();
  const { error } = await admin.from("audit_logs").insert({
    actor_user_id: input.actorId,
    business_id: input.businessId,
    action: input.action,
    entity_type: input.type,
    entity_id: input.id,
    before_data: input.before ?? null,
    after_data: input.after ?? null,
  });
  if (error) throw new Error(`Unable to write audit log: ${error.message}`);
}

const settingSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(250).optional(),
  display_order: z.coerce.number().int().min(0).max(999),
});

export async function createCategory(
  _state: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  const { profile, businessId, supabase } = await context();
  const parsed = settingSchema.safeParse({
    name: formData.get("name"),
    description: String(formData.get("description") ?? ""),
    display_order: formData.get("display_order") || 0,
  });
  if (!parsed.success) return { error: "Revisa los datos de la categoría." };
  const { data, error } = await supabase
    .from("categories")
    .insert({ ...parsed.data, business_id: businessId })
    .select()
    .single();
  if (error || !data) return { error: error?.message ?? "No se pudo crear." };
  await audit({ action: "category.created", type: "category", id: data.id, businessId, actorId: profile.id, after: parsed.data });
  revalidatePath("/settings");
  return { success: "Categoría creada." };
}

export async function toggleCategory(id: string, isActive: boolean) {
  const { profile, businessId, supabase } = await context();
  const { error } = await supabase.from("categories").update({ is_active: isActive }).eq("id", id);
  if (error) throw new Error(error.message);
  await audit({ action: "category.status_changed", type: "category", id, businessId, actorId: profile.id, after: { is_active: isActive } });
  revalidatePath("/settings");
}

export async function deleteCategory(id: string): Promise<{ error?: string }> {
  const { profile, businessId, supabase } = await context();
  const { count, error: usageError } = await supabase.from("products").select("*", { count: "exact", head: true }).eq("category_id", id);
  if (usageError) return { error: usageError.message };
  if ((count ?? 0) > 0) return { error: "No puedes borrar esta categoría porque está asignada a uno o más productos. Cambia primero la categoría de esos productos." };
  const { error } = await supabase.from("categories").delete().eq("id", id);
  if (error) return { error: "No se pudo borrar la categoría porque contiene información relacionada." };
  await audit({ action: "category.deleted", type: "category", id, businessId, actorId: profile.id });
  revalidatePath("/settings");
  return {};
}

export async function updateCategory(id: string, formData: FormData) {
  const { profile, businessId, supabase } = await context();
  const parsed = settingSchema.safeParse({
    name: formData.get("name"),
    description: "",
    display_order: formData.get("display_order") || 0,
  });
  if (!parsed.success) throw new Error("Datos de categoría inválidos.");
  const { error } = await supabase
    .from("categories")
    .update(parsed.data)
    .eq("id", id);
  if (error) throw new Error(error.message);
  await audit({ action: "category.updated", type: "category", id, businessId, actorId: profile.id, after: parsed.data });
  revalidatePath("/settings");
}

async function parsePaymentCash(
  supabase: Awaited<ReturnType<typeof createClient>>,
  businessId: string,
  formData: FormData,
): Promise<{ is_cash: boolean; cash_currency: string | null } | { error: string }> {
  const isCash = formData.get("is_cash") === "on";
  if (!isCash) return { is_cash: false, cash_currency: null };
  const raw = String(formData.get("cash_currency") ?? "").trim().toUpperCase();
  if (!raw) return { is_cash: true, cash_currency: null };
  if (!/^[A-Z]{3}$/.test(raw)) return { error: "Moneda de efectivo inválida." };
  const [{ data: business, error: businessError }, { data: currencies, error: currencyError }] = await Promise.all([
    supabase.from("businesses").select("currency_code, enable_multicurrency").eq("id", businessId).single(),
    supabase.from("business_currencies").select("currency_code").eq("business_id", businessId),
  ]);
  if (businessError || !business || currencyError) return { error: "No se pudo verificar la moneda del negocio." };
  if (raw === business.currency_code) return { is_cash: true, cash_currency: null };
  if (!business.enable_multicurrency || !(currencies ?? []).some((item) => item.currency_code === raw)) {
    return { error: "La moneda seleccionada no está disponible para este negocio." };
  }
  return { is_cash: true, cash_currency: raw };
}

export async function createPaymentMethod(
  _state: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  const { profile, businessId, supabase } = await context();
  const parsed = settingSchema.omit({ description: true }).safeParse({
    name: formData.get("name"),
    display_order: formData.get("display_order") || 0,
  });
  if (!parsed.success) return { error: "Revisa los datos del método." };
  const cash = await parsePaymentCash(supabase, businessId, formData);
  if ("error" in cash) return { error: cash.error };
  const payment = { ...parsed.data, ...cash };
  const { data, error } = await supabase
    .from("payment_methods")
    .insert({ ...payment, business_id: businessId })
    .select()
    .single();
  if (error || !data) return { error: error?.message ?? "No se pudo crear." };
  await audit({ action: "payment_method.created", type: "payment_method", id: data.id, businessId, actorId: profile.id, after: payment });
  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { success: "Método de pago creado." };
}

export async function togglePaymentMethod(id: string, isActive: boolean) {
  const { profile, businessId, supabase } = await context();
  const { error } = await supabase.from("payment_methods").update({ is_active: isActive }).eq("id", id);
  if (error) throw new Error(error.message);
  await audit({ action: "payment_method.status_changed", type: "payment_method", id, businessId, actorId: profile.id, after: { is_active: isActive } });
  revalidatePath("/settings");
}

export async function deletePaymentMethod(id: string): Promise<{ error?: string }> {
  const { profile, businessId, supabase } = await context();
  const [{ count: salesCount }, { count: paymentsCount }, { count: receivablePaymentsCount }] = await Promise.all([
    supabase.from("sales").select("*", { count: "exact", head: true }).eq("payment_method_id", id),
    supabase.from("sale_payments").select("*", { count: "exact", head: true }).eq("payment_method_id", id),
    supabase.from("receivable_payments").select("*", { count: "exact", head: true }).eq("payment_method_id", id),
  ]);
  if ((salesCount ?? 0) + (paymentsCount ?? 0) + (receivablePaymentsCount ?? 0) > 0) {
    return { error: "No puedes borrar este método porque ya fue utilizado en ventas o abonos. Puedes conservarlo para mantener el historial." };
  }
  const { error } = await supabase.from("payment_methods").delete().eq("id", id);
  if (error) return { error: "No se pudo borrar el método de pago porque contiene información relacionada." };
  await audit({ action: "payment_method.deleted", type: "payment_method", id, businessId, actorId: profile.id });
  revalidatePath("/settings");
  return {};
}

export async function updatePaymentMethod(id: string, formData: FormData) {
  const { profile, businessId, supabase } = await context();
  const parsed = settingSchema.omit({ description: true }).safeParse({
    name: formData.get("name"),
    display_order: formData.get("display_order") || 0,
  });
  if (!parsed.success) throw new Error("Datos de método inválidos.");
  const cash = await parsePaymentCash(supabase, businessId, formData);
  if ("error" in cash) throw new Error(cash.error);
  const payment = { ...parsed.data, ...cash };
  const { error } = await supabase
    .from("payment_methods")
    .update(payment)
    .eq("id", id);
  if (error) throw new Error(error.message);
  await audit({ action: "payment_method.updated", type: "payment_method", id, businessId, actorId: profile.id, after: payment });
  revalidatePath("/settings");
  revalidatePath("/sales/new");
}

export async function reorderSettings(kind: "categories" | "payment_methods", orderedIds: string[]) {
  const parsed = z.object({ kind: z.enum(["categories", "payment_methods"]), ids: z.array(z.uuid()).max(200) }).safeParse({ kind, ids: orderedIds });
  if (!parsed.success) throw new Error("Orden inválido.");
  const { profile, businessId, supabase } = await context();
  const { data, error: readError } = await supabase.from(kind).select("id");
  if (readError) throw new Error(readError.message);
  const allowed = new Set((data ?? []).map((item) => item.id));
  if (parsed.data.ids.length !== allowed.size || parsed.data.ids.some((id) => !allowed.has(id))) throw new Error("La lista cambió. Recarga e inténtalo nuevamente.");
  const results = await Promise.all(parsed.data.ids.map((id, index) => supabase.from(kind).update({ display_order: index }).eq("id", id)));
  const updateError = results.find((result) => result.error)?.error;
  if (updateError) throw new Error(updateError.message);
  await audit({ action: `${kind}.reordered`, type: kind, id: "order", businessId, actorId: profile.id, after: { ids: parsed.data.ids } });
  revalidatePath("/settings");
}

const productSchema = z.object({
  pricing_mode: z.enum(["fixed", "individual", "global"]).default("fixed"),
  markup_percent: z.number().min(0).max(10000).multipleOf(0.01).nullable().default(null),
  sale_unit: z.enum(saleUnits).default("unit"),
  name: z.string().trim().min(1).max(160),
  sku: z.string().trim().max(80).optional(),
  description: z.string().trim().max(1000).optional(),
  category_id: z.union([z.literal(""), z.uuid()]),
  supplier_id: z.union([z.literal(""), z.uuid()]).transform((value) => value || null).optional(),
  cost_price: productCostSchema,
  sale_price: salePriceSchema,
  stock_quantity: z.coerce.number().int().min(0),
  low_stock_threshold: z.coerce.number().int().min(0),
  is_active: z.enum(["true", "false"]).transform((value) => value === "true"),
}).refine((product) => product.pricing_mode === "individual" ? product.markup_percent !== null : product.markup_percent === null, { message: "Porcentaje inválido" });

function productInput(formData: FormData) {
  const measure = productSchema.shape.sale_unit.safeParse(formData.get("sale_unit") ?? undefined);
  if (!measure.success) return productSchema.safeParse({});
  const saleUnit = measure.data;
  let stock: number;
  let threshold: number;
  try {
    stock = quantityFromInput(Number(formData.get("stock_quantity")), saleUnit);
    threshold = quantityFromInput(Number(formData.get("low_stock_threshold")), saleUnit);
  } catch {
    return productSchema.safeParse({});
  }
  return productSchema.safeParse({
    pricing_mode: formData.get("pricing_mode") || "fixed",
    markup_percent: formData.get("pricing_mode") === "individual" && String(formData.get("markup_percent") ?? "").trim() !== "" ? Number(formData.get("markup_percent")) : null,
    sale_unit: saleUnit,
    name: formData.get("name"),
    sku: formData.get("sku"),
    description: formData.get("description"),
    category_id: formData.get("category_id"),
    supplier_id: formData.get("supplier_id") ?? undefined,
    cost_price: formData.get("cost_price"),
    sale_price: formData.get("pricing_mode") && formData.get("pricing_mode") !== "fixed" ? "0" : formData.get("sale_price"),
    stock_quantity: stock,
    low_stock_threshold: threshold,
    is_active: formData.get("is_active"),
  });
}

function productWriteError(error: { code?: string; message: string }) {
  if (error.message.includes("SUPPLIER_UNAVAILABLE") || error.message.includes("SUPPLIERS_DISABLED") || error.message.includes("products_supplier_fk")) {
    return "El proveedor seleccionado no está disponible para este negocio.";
  }
  if (error.message.includes("CATALOG_BARCODE_IN_USE")) return "Este código de barras ya está en uso en una presentación.";
  if (error.message.includes("GLOBAL_MARKUP_NOT_CONFIGURED")) return "Configura primero el porcentaje global en Configuración → Precios.";
  if (error.message.includes("INVALID_MARKUP")) return "Revisa el porcentaje de incremento sobre el costo.";
  if (error.code === "22003") return "El precio calculado supera el importe permitido. Reduce el costo o el porcentaje.";
  if (error.code === "40P01") return "El porcentaje global cambió al mismo tiempo. Vuelve a guardar el producto.";
  return error.message;
}

export async function createProduct(
  _state: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  const { profile, businessId, supabase } = await context();
  const parsed = productInput(formData);
  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    return { error: fields.cost_price?.[0] ?? fields.sale_price?.[0] ?? "Revisa precios, cantidades y campos obligatorios." };
  }
  const payload = { ...parsed.data, business_id: businessId, category_id: parsed.data.category_id || null, sku: parsed.data.sku || null, description: parsed.data.description || null };
  const { data, error } = await supabase.from("products").insert(payload).select().single();
  if (error || !data) return { error: error ? productWriteError(error) : "No se pudo crear." };
  await audit({ action: "product.created", type: "product", id: data.id, businessId, actorId: profile.id, after: data });
  revalidatePath("/products");
  revalidatePath("/settings");
  if (formData.get("stay_on_list") === "true") return { success: "Producto creado correctamente." };
  redirect(`/products/${data.id}`);
}

export async function updateProduct(
  id: string,
  _state: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  const { profile, businessId, supabase } = await context();
  const parsed = productInput(formData);
  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    return { error: fields.cost_price?.[0] ?? fields.sale_price?.[0] ?? "Revisa precios, cantidades y campos obligatorios." };
  }
  const { data: before } = await supabase.from("products").select().eq("id", id).single();
  if (!before) return { error: "El producto no existe." };
  if (before.sale_unit !== parsed.data.sale_unit) return { error: "El tipo de venta no se puede cambiar después de crear el producto. Crea otro producto para usar una medida diferente." };
  const { data: business } = await supabase.from("businesses").select("enable_stock_adjustments").eq("id", businessId).single();
  const payload = { ...parsed.data, stock_quantity: business?.enable_stock_adjustments ? before.stock_quantity : parsed.data.stock_quantity, category_id: parsed.data.category_id || null, sku: parsed.data.sku || null, description: parsed.data.description || null };
  const submittedVersion = formData.get("updated_at");
  const expectedVersion = z.iso.datetime({ offset: true }).safeParse(submittedVersion ?? before.updated_at);
  if (!expectedVersion.success) return { error: "Recarga el producto antes de guardar." };
  // A purchase or sale recorded after the form opened may have changed stock or cost.
  const { data: saved, error } = await supabase.from("products").update(payload)
    .eq("id", id).eq("updated_at", expectedVersion.data).select().maybeSingle();
  if (error) return { error: productWriteError(error) };
  if (!saved) return { error: "El producto cambió mientras lo editabas. Recarga la ficha para ver los datos actuales antes de guardar." };
  await audit({ action: before.stock_quantity !== payload.stock_quantity ? "product.stock_updated" : "product.updated", type: "product", id, businessId, actorId: profile.id, before, after: saved });
  revalidatePath("/products");
  revalidatePath(`/products/${id}`);
  revalidatePath("/settings");
  return { success: "Producto actualizado." };
}

export async function deleteProduct(id: string): Promise<CatalogState> {
  const { businessId, supabase } = await context();
  if (!z.uuid().safeParse(id).success) return { error: "El producto no existe." };

  const historyError = "El producto tiene ventas, compras o ajustes de inventario. Puedes cambiar su estado a Inactivo.";
  const eligible = await getProductDeleteEligibility(id);
  if (eligible === false) return { error: historyError };
  if (eligible === null) return { error: "No se pudo comprobar el historial. Intenta nuevamente." };

  const { data: deleted, error } = await supabase.from("products").delete()
    .eq("business_id", businessId).eq("id", id).select("image_path").maybeSingle();
  if (error?.code === "23503" || error?.code === "23001") return { error: historyError };
  if (error) return { error: "No se pudo eliminar el producto. Intenta nuevamente." };
  if (!deleted) return { error: "El producto ya no está disponible." };

  const path = deleted.image_path;
  if (path?.startsWith(`${businessId}/`)) {
    // A restored backup can reference the same file from more than one record.
    const [products, business] = await Promise.all([
      supabase.from("products").select("id").eq("image_path", path).limit(1),
      supabase.from("businesses").select("id").eq("id", businessId).eq("logo_path", path).maybeSingle(),
    ]);
    if (products.error || business.error) {
      console.error("No se pudo comprobar si la foto eliminada sigue en uso.", { productId: id });
    } else if (!products.data.length && !business.data) {
      const { error: storageError } = await supabase.storage.from("business-assets").remove([path]);
      if (storageError) console.error("No se pudo limpiar la foto del producto eliminado.", { productId: id, code: storageError.name });
    }
  }

  revalidatePath("/products");
  revalidatePath("/");
  redirect("/products");
}

const adjustmentSchema = z.object({
  new_quantity: z.coerce.number().int().min(0),
  reason: z.string().trim().min(3).max(250),
});

export async function adjustProductStock(id: string, _state: CatalogState, formData: FormData): Promise<CatalogState> {
  const { supabase } = await context();
  const { data: product } = await supabase.from("products").select("sale_unit").eq("id", id).single();
  if (!product) return { error: "El producto no existe." };
  let quantity: number;
  try { quantity = quantityFromInput(Number(formData.get("new_quantity")), product.sale_unit); }
  catch (error) { return { error: error instanceof Error ? error.message : "Cantidad inválida." }; }
  const parsed = adjustmentSchema.safeParse({ new_quantity: quantity, reason: formData.get("reason") });
  if (!parsed.success) return { error: "Indica la nueva cantidad y un motivo." };
  const { error } = await supabase.rpc("adjust_product_stock", {
    p_product_id: id,
    p_new_quantity: parsed.data.new_quantity,
    p_reason: parsed.data.reason,
  });
  if (error) return { error: error.message };
  revalidatePath("/products");
  revalidatePath(`/products/${id}`);
  return { success: "Existencia ajustada correctamente." };
}

export async function uploadProductImage(
  id: string,
  _state: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  const { profile, businessId, supabase } = await context();
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) return { error: "Selecciona una imagen." };
  if (file.size > 5 * 1024 * 1024) return { error: "La imagen supera 5 MB." };
  const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  const extension = extensions[file.type];
  if (!extension) return { error: "Usa JPG, PNG o WebP." };
  const path = `${businessId}/products/${id}.${extension}`;
  const { error: uploadError } = await supabase.storage.from("business-assets").upload(path, file, { contentType: file.type, upsert: true });
  if (uploadError) return { error: uploadError.message };
  const { data: updated, error } = await supabase.from("products").update({ image_path: path })
    .eq("id", id).select("id").maybeSingle();
  if (error) return { error: error.message };
  if (!updated) {
    await supabase.storage.from("business-assets").remove([path]);
    return { error: "El producto ya no está disponible." };
  }
  await audit({ action: "product.image_updated", type: "product", id, businessId, actorId: profile.id, after: { image_path: path } });
  revalidatePath(`/products/${id}`);
  return { success: "Imagen actualizada." };
}

function parseCsvLine(line: string) {
  const values: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && quoted && line[index + 1] === '"') { value += '"'; index += 1; }
    else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) { values.push(value.trim()); value = ""; }
    else value += character;
  }
  values.push(value.trim());
  return values;
}

export async function importProducts(_state: CatalogState, formData: FormData): Promise<CatalogState> {
  const { profile, businessId, supabase } = await context();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Selecciona un archivo CSV." };
  if (file.size > 1024 * 1024) return { error: "El archivo supera 1 MB." };
  const lines = (await file.text()).replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  if (lines.length < 2 || lines.length > 501) return { error: "Incluye entre 1 y 500 productos." };
  const headers = parseCsvLine(lines[0]).map((header) => header.toLowerCase());
  const required = ["nombre", "precio_costo", "precio_venta"];
  if (required.some((header) => !headers.includes(header))) return { error: "Faltan columnas: nombre, precio_costo o precio_venta." };
  const { data: categories } = await supabase.from("categories").select("id, name");
  const categoryMap = new Map((categories ?? []).map((category) => [category.name.toLowerCase(), category.id]));
  const payload = [];
  for (let index = 1; index < lines.length; index += 1) {
    const values = parseCsvLine(lines[index]);
    const row = Object.fromEntries(headers.map((header, position) => [header, values[position] ?? ""]));
    const type = row.tipo_venta?.toLowerCase();
    const normalizedType = type === "peso" ? "weight"
      : type === "litro" || type === "litros" ? "liter"
        : type === "unidad" ? "unit" : type || undefined;
    const measure = productSchema.shape.sale_unit.safeParse(normalizedType);
    if (!measure.success) return { error: `Tipo de venta inválido en la fila ${index + 1}. Usa unidad, peso o litro.` };
    const saleUnit = measure.data;
    let stock: number;
    let threshold: number;
    try {
      stock = quantityFromInput(Number(row.existencia || 0), saleUnit);
      threshold = quantityFromInput(Number(row.minimo || 0), saleUnit);
    } catch { return { error: `Cantidad inválida en la fila ${index + 1}.` }; }
    const parsed = productSchema.safeParse({
      sale_unit: saleUnit,
      name: row.nombre, sku: row.sku, description: row.descripcion,
      category_id: row.categoria ? categoryMap.get(row.categoria.toLowerCase()) ?? "" : "",
      cost_price: row.precio_costo, sale_price: row.precio_venta || "0",
      stock_quantity: stock, low_stock_threshold: threshold,
      is_active: "true",
    });
    if (!parsed.success) {
      const fields = parsed.error.flatten().fieldErrors;
      const priceError = fields.cost_price?.[0] ?? fields.sale_price?.[0];
      return { error: priceError ? `Fila ${index + 1}. ${priceError}` : `La fila ${index + 1} contiene datos inválidos.` };
    }
    payload.push({ ...parsed.data, business_id: businessId, category_id: parsed.data.category_id || null, sku: parsed.data.sku || null, description: parsed.data.description || null });
  }
  const { error } = await supabase.from("products").insert(payload);
  if (error) return { error: `No se pudo importar: ${error.message}` };
  await audit({ action: "products.imported", type: "product", id: "bulk", businessId, actorId: profile.id, after: { count: payload.length } });
  revalidatePath("/products");
  return { success: `${payload.length} productos importados correctamente.` };
}
