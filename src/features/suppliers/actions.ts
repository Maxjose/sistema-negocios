"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fractionalMeasure, quantityFromInput, saleUnits } from "@/features/catalog/measurement";
import { joinPhone, phoneCountries } from "@/features/customers/phone";
import { getSuppliersContext } from "./data";
import type { SupplierActionState } from "./types";

const nullableText = (max: number) => z.string().trim().max(max).transform((value) => value || null);
const supplierFields = z.object({
  name: z.string().trim().min(2).max(160),
  contact_name: nullableText(160),
  tax_id: nullableText(80),
  phone: z.string().regex(/^\+[1-9][0-9]{6,14}$/).nullable(),
  email: nullableText(254).refine((email) => email === null || z.email().safeParse(email).success),
  address: nullableText(500),
  notes: nullableText(1000),
});

function databaseError(error: { code?: string; message: string }, fallback: string) {
  const messages: Record<string, string> = {
    SUPPLIERS_DISABLED: "Proveedores está desactivado para este negocio.",
    SUPPLIER_UNAVAILABLE: "El proveedor ya no está disponible.",
    PURCHASE_PRODUCT_UNAVAILABLE: "Un producto ya no está disponible o cambió su unidad. Revisa la compra.",
    INVALID_PURCHASE: "Revisa la fecha de compra, el vencimiento y los productos.",
    INVALID_PURCHASE_ITEM: "Revisa las cantidades y costos de la compra.",
    PURCHASE_CREDIT_REQUIRES_TOTAL: "Una compra a crédito debe tener un total mayor que cero.",
    PAYABLE_UNAVAILABLE: "La cuenta por pagar ya no está disponible.",
    INVALID_PAYABLE_PAYMENT: "El abono debe ser mayor que cero, con hasta dos decimales y dentro del saldo pendiente.",
    SUPPLIER_PAYMENT_METHOD_UNAVAILABLE: "El método de pago ya no está disponible.",
    RESTORE_IN_PROGRESS: "Hay una restauración en curso. Vuelve a intentarlo cuando termine.",
    MAINTENANCE_MODE: "Monii está en mantenimiento. Vuelve a intentarlo cuando termine.",
    GLOBAL_MARKUP_NOT_CONFIGURED: "Configura el porcentaje global de precios antes de actualizar el costo.",
  };
  if (messages[error.message]) return messages[error.message];
  if (error.code === "22003") return "Una cantidad o un importe supera el máximo permitido.";
  if (error.code === "40001" || error.code === "40P01") return "Otro cambio se guardó al mismo tiempo. Intenta de nuevo.";
  return fallback;
}

export async function saveSupplier(id: string | null, _state: SupplierActionState, form: FormData): Promise<SupplierActionState> {
  const { supabase } = await getSuppliersContext();
  if (id && !z.uuid().safeParse(id).success) return { error: "Proveedor inválido." };
  const country = String(form.get("country") ?? "");
  const localPhone = String(form.get("localPhone") ?? "").trim();
  if (localPhone && (!phoneCountries.some(({ code }) => code === country) || !/^[0-9(). +\-]{6,25}$/.test(localPhone))) {
    return { error: "Revisa el código de país y el número de teléfono." };
  }
  const parsed = supplierFields.safeParse({
    name: form.get("name"), contact_name: form.get("contact_name"), tax_id: form.get("tax_id"),
    phone: joinPhone(country, localPhone), email: form.get("email"), address: form.get("address"), notes: form.get("notes"),
  });
  if (!parsed.success) return { error: "Revisa el nombre, el teléfono, el correo y la longitud de los campos." };
  const { data, error } = await supabase.rpc("save_supplier", {
    p_id: id, p_values: parsed.data, p_operation: id ? "update" : "create",
  });
  if (error) return { error: databaseError(error, "No se pudo guardar el proveedor.") };
  revalidatePath("/suppliers", "layout");
  revalidatePath("/products", "layout");
  if (!id) redirect(`/suppliers/${data}`);
  return { success: "Cambios guardados." };
}

export async function changeSupplierState(id: string, _state: SupplierActionState, form: FormData): Promise<SupplierActionState> {
  const { supabase } = await getSuppliersContext();
  const operation = form.get("operation");
  if (!z.uuid().safeParse(id).success || (operation !== "activate" && operation !== "deactivate" && operation !== "delete")) {
    return { error: "Operación inválida." };
  }
  if (operation === "delete" && form.get("confirm") !== "on") return { error: "Confirma que quieres eliminar este proveedor." };
  const { error } = await supabase.rpc("save_supplier", {
    p_id: id, p_values: { is_active: operation === "activate" }, p_operation: operation === "delete" ? "delete" : "status",
  });
  if (error?.code === "23503") return { error: "Este proveedor tiene productos o compras asociados. Puedes desactivarlo." };
  if (error) return { error: databaseError(error, "No se pudo cambiar el estado del proveedor.") };
  revalidatePath("/suppliers", "layout");
  revalidatePath("/products", "layout");
  if (operation === "delete") redirect("/suppliers");
  return { success: operation === "activate" ? "Proveedor activado." : "Proveedor desactivado." };
}

const purchaseItem = z.object({
  product_id: z.uuid(),
  sale_unit: z.enum(saleUnits),
  quantity: z.string().regex(/^\d{1,10}(\.\d{1,3})?$/),
  unit_cost: z.string().regex(/^\d{1,12}(\.\d{1,4})?$/),
  update_cost: z.boolean(),
});

const purchaseSchema = z.object({
  id: z.uuid(),
  supplier: z.uuid(),
  invoice: z.string().trim().min(1).max(100),
  purchasedOn: z.iso.date(),
  paymentType: z.enum(["cash", "credit"]),
  dueDate: z.union([z.iso.date(), z.literal("")]),
  notes: nullableText(1000),
  items: z.array(purchaseItem).min(1).max(100),
});

export async function registerPurchase(_state: SupplierActionState, form: FormData): Promise<SupplierActionState> {
  const { supabase, today } = await getSuppliersContext();
  const rawItems = form.get("items");
  if (typeof rawItems !== "string" || rawItems.length > 50_000) return { error: "Revisa los productos de la compra." };
  let items: unknown;
  try {
    items = JSON.parse(rawItems);
  } catch {
    return { error: "Revisa los productos de la compra." };
  }
  const parsed = purchaseSchema.safeParse({
    id: form.get("id"), supplier: form.get("supplier"), invoice: form.get("invoice"),
    purchasedOn: form.get("purchasedOn"), paymentType: form.get("paymentType"),
    dueDate: form.get("dueDate") ?? "", notes: form.get("notes"), items,
  });
  if (!parsed.success) return { error: "Completa el proveedor, la factura, las fechas y los productos con sus cantidades y costos." };
  const purchase = parsed.data;
  const credit = purchase.paymentType === "credit";
  if (purchase.purchasedOn > today || (credit && purchase.dueDate < purchase.purchasedOn)) {
    return { error: "La compra debe ser de hoy o anterior. Para compras a crédito, indica un vencimiento igual o posterior a la compra." };
  }
  if (new Set(purchase.items.map((item) => item.product_id)).size !== purchase.items.length) {
    return { error: "Incluye cada producto una sola vez por factura." };
  }
  let lines;
  try {
    lines = purchase.items.map((item) => {
      if (!fractionalMeasure(item.sale_unit) && item.quantity.includes(".")) throw new Error("INVALID_QUANTITY");
      const quantity = quantityFromInput(Number(item.quantity), item.sale_unit);
      if (quantity <= 0) throw new Error("INVALID_QUANTITY");
      return { ...item, quantity };
    });
  } catch {
    return { error: "Usa cantidades positivas. Ingresa unidades enteras o hasta tres decimales para kilos y litros." };
  }
  const { data, error } = await supabase.rpc("confirm_purchase", {
    p_id: purchase.id, p_supplier: purchase.supplier, p_invoice: purchase.invoice, p_purchased_on: purchase.purchasedOn,
    p_payment_type: purchase.paymentType, p_due_date: credit ? purchase.dueDate : null, p_notes: purchase.notes, p_items: lines,
  });
  if (error?.code === "23505") return { error: "Ya existe una factura con ese número para el proveedor o hay un producto repetido." };
  if (error) return { error: databaseError(error, "No se pudo registrar la compra.") };
  revalidatePath("/suppliers", "layout");
  revalidatePath("/products", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/sales/new");
  redirect(`/suppliers/purchases/${data}`);
}

const paymentSchema = z.object({
  id: z.uuid(),
  amount: z.string().regex(/^\d{1,14}(\.\d{1,2})?$/),
  method: z.uuid(),
  notes: nullableText(1000),
});

export async function registerPayablePayment(payable: string, _state: SupplierActionState, form: FormData): Promise<SupplierActionState> {
  const { supabase } = await getSuppliersContext();
  const parsed = paymentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success || !z.uuid().safeParse(payable).success) {
    return { error: "Indica un importe con hasta dos decimales y selecciona el método de pago." };
  }
  const { id, amount, method, notes } = parsed.data;
  const { error } = await supabase.rpc("record_payable_payment", {
    p_id: id, p_payable: payable, p_amount: amount, p_method: method, p_notes: notes,
  });
  if (error) return { error: databaseError(error, "No se pudo registrar el abono.") };
  revalidatePath("/suppliers", "layout");
  redirect(`/suppliers/payables/${payable}?abono=${id}`);
}
