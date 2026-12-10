"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { saleUnits } from "@/features/catalog/measurement";
import { salePriceSchema } from "@/features/catalog/product-cost";
import { requireBusinessMember, requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type SaleState = { error?: string; saleId?: string; refreshCatalog?: boolean };
const saleSchema = z.object({
  items: z.array(z.object({
    product_id: z.uuid(),
    quantity: z.number().int().positive().max(2_147_483_647),
    sale_unit: z.enum(saleUnits),
    unit_price: z.union([z.string(), z.number().transform(String)]).pipe(salePriceSchema),
    presentation_id: z.uuid().optional(),
    units_per_presentation: z.number().int().min(2).max(2_147_483_647).optional(),
  }).refine((item) => item.presentation_id
    ? item.sale_unit === "unit" && item.units_per_presentation !== undefined
    : item.units_per_presentation === undefined)).min(1).max(100),
  exchange_rates: z.array(z.object({
    currency: z.string().regex(/^[A-Z]{3}$/),
    rate: z.number().positive(),
    increment: z.number().positive(),
  })).max(100),
  payments: z.array(z.object({
    payment_method_id: z.string(),
    amount: z.number().min(0).max(999_999_999_999.99).multipleOf(0.01),
    cash_received: z.number().positive().max(999_999_999_999.99).multipleOf(0.01).optional(),
    cash_currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  })).max(5),
  discount: z.number().min(0).max(999_999_999_999.99).refine((amount) => Number(amount.toFixed(2)) === amount),
  note: z.string().max(500),
  sale_type: z.enum(["cash", "credit"]),
  customer_id: z.union([z.literal(""), z.uuid()]),
  due_date: z.string(),
  currency_code: z.string(),
});

export async function confirmSale(_state: SaleState, formData: FormData): Promise<SaleState> {
  const profile = await requireBusinessMember();
  const saleType = formData.get("sale_type") === "credit" ? "credit" : "cash";
  let items: unknown;
  let payments: unknown;
  let exchangeRates: unknown;
  try {
    items = JSON.parse(String(formData.get("items")));
    payments = saleType === "credit" ? [] : JSON.parse(String(formData.get("payments")));
    exchangeRates = JSON.parse(String(formData.get("exchange_rates")));
  } catch {
    return { error: "La venta contiene datos inválidos." };
  }
  const parsed = saleSchema.safeParse({
    items,
    payments,
    exchange_rates: exchangeRates,
    discount: Number(formData.get("discount") || 0),
    note: String(formData.get("note") || ""),
    sale_type: saleType,
    customer_id: String(formData.get("customer_id") || ""),
    due_date: String(formData.get("due_date") || ""),
    currency_code: String(formData.get("currency_code") || ""),
  });
  if (!parsed.success) return { error: "Revisa los productos, cantidades y pagos." };
  if (profile.role === "seller" && parsed.data.discount > 0 && !profile.can_discount) return { error: "El dueño no ha autorizado descuentos para tu cuenta." };
  if (profile.role === "seller" && parsed.data.sale_type === "credit" && !profile.can_credit) return { error: "El dueño no ha autorizado ventas a crédito para tu cuenta." };
  const supabase = await createClient();
  if (parsed.data.sale_type === "credit" && (!parsed.data.customer_id || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.data.due_date))) {
    return { error: "Selecciona el cliente y la fecha de vencimiento." };
  }
  if (parsed.data.sale_type === "cash" && (!parsed.data.payments.length || !/^[A-Z]{3}$/.test(parsed.data.currency_code) ||
    parsed.data.payments.some((payment) => {
      const sameCurrency = !payment.cash_currency || payment.cash_currency === parsed.data.currency_code;
      return !z.uuid().safeParse(payment.payment_method_id).success || payment.amount <= 0 ||
        (sameCurrency && payment.cash_received !== undefined && payment.cash_received < payment.amount);
    }))) {
    return { error: "Revisa los métodos y montos de pago." };
  }
  const { data, error } = await supabase.rpc("confirm_pos_sale", {
    p_items: parsed.data.items,
    p_payments: parsed.data.payments,
    p_customer_id: parsed.data.customer_id || null,
    p_due_date: parsed.data.sale_type === "credit" ? parsed.data.due_date : null,
    p_discount: parsed.data.discount,
    p_note: parsed.data.note,
    p_currency_code: parsed.data.currency_code,
    p_expected_rates: parsed.data.exchange_rates,
  });
  if (error) {
    if (error.message.includes("SALE_RATE_CHANGED")) return { error: "La tasa o el redondeo cambió. Revisa el carrito antes de confirmar.", refreshCatalog: true };
    if (error.message.includes("CASH_CURRENCY_UNAVAILABLE")) return { error: "La moneda de este método en efectivo no tiene una tasa activa. Actívala en Configuración → Monedas o elige otro método.", refreshCatalog: true };
    if (error.message.includes("SALE_PRICE_CHANGED")) return { error: "El precio de un producto cambió. Revisa el carrito antes de confirmar.", refreshCatalog: true };
    if (error.message.includes("SELLER_DISCOUNTS_DISABLED")) return { error: "El dueño no ha autorizado descuentos para tu cuenta." };
    if (error.message.includes("SELLER_CREDITS_DISABLED")) return { error: "El dueño no ha autorizado ventas a crédito para tu cuenta." };
    if (error.message.includes("PRESENTATION_CHANGED")) return { error: "Una presentación cambió o ya no está disponible. Revisa el carrito.", refreshCatalog: true };
    if (error.message.includes("SALE_UNIT_CHANGED") || error.message.includes("PRODUCT_NOT_AVAILABLE")) {
      return { error: "Un producto cambió o ya no está disponible. Revisa el carrito.", refreshCatalog: true };
    }
    if (error.message.includes("INSUFFICIENT_STOCK")) return { error: "La existencia cambió. Revisa las cantidades.", refreshCatalog: true };
    if (error.message.includes("DISCOUNTS_DISABLED")) return { error: "Los descuentos están desactivados para este negocio." };
    if (error.message.includes("SALE_NOTES_DISABLED")) return { error: "Las notas están desactivadas para este negocio." };
    if (error.message.includes("PAYMENT_TOTAL_MISMATCH")) return { error: "Los pagos deben sumar exactamente el total." };
    if (error.message.includes("SALE_CURRENCY_CHANGED")) return { error: "La moneda del negocio cambió. Recarga la página antes de confirmar la venta." };
    if (error.message.includes("INVALID_CASH_PAYMENT")) return { error: "Revisa los métodos de pago y el efectivo recibido. Si cambió un método, recarga la página." };
    if (error.message.includes("CREDITS_DISABLED")) return { error: "Las ventas a crédito están desactivadas." };
    if (error.message.includes("INVALID_CUSTOMER")) return { error: "El cliente no está disponible." };
    if (error.message.includes("INVALID_DUE_DATE")) return { error: "La fecha de vencimiento no es válida." };
    return { error: `No se pudo confirmar la venta: ${error.message}` };
  }
  revalidatePath("/products");
  revalidatePath("/sales");
  revalidatePath("/sales/new");
  return { saleId: String(data) };
}

export async function voidSale(id: string, formData: FormData) {
  await requireRole("owner");
  const reason = String(formData.get("reason") || "").trim();
  if (reason.length < 3) throw new Error("El motivo debe tener al menos 3 caracteres.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_sale", { p_sale_id: id, p_reason: reason });
  if (error) throw new Error(error.message);
  revalidatePath("/products");
  revalidatePath("/sales");
  revalidatePath(`/sales/${id}`);
}
