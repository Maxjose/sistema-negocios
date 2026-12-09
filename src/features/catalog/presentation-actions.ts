"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { CatalogState } from "./actions";
import { salePriceSchema } from "./product-cost";

const uuid = z.uuid();
const maxQuantity = 2_147_483_647;
const presentationSchema = z.object({
  name: z.string().trim().min(1).max(80),
  units_per_presentation: z.coerce.number().int().min(2).max(maxQuantity),
  sale_price: salePriceSchema,
  barcode: z.string().trim().max(80).transform((value) => value || null),
});

function updateProductPages(productId: string) {
  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  revalidatePath("/sales/new");
}

export async function saveProductPresentation(
  productId: string,
  presentationId: string | null,
  _state: CatalogState,
  form: FormData,
): Promise<CatalogState> {
  const profile = await requireRole("owner");
  if (!profile.business_id || !uuid.safeParse(productId).success || (presentationId && !uuid.safeParse(presentationId).success)) {
    return { error: "No se encontró el producto." };
  }
  const input = presentationSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.flatten().fieldErrors.sale_price?.[0] ?? "Revisa el nombre, las unidades por empaque y el precio." };

  const supabase = await createClient();
  const presentations = supabase.from("product_presentations");
  const operation = presentationId
    ? presentations.update(input.data).eq("id", presentationId).eq("product_id", productId).eq("business_id", profile.business_id)
    : presentations.insert({ ...input.data, product_id: productId, business_id: profile.business_id });
  const { data, error } = await operation.select("id").maybeSingle();
  if (error?.message.includes("PRESENTATIONS_REQUIRE_UNIT_PRODUCT")) return { error: "Solo puedes agregar presentaciones a productos vendidos por unidad." };
  if (error?.message.includes("CATALOG_BARCODE_IN_USE") || error?.message.includes("product_presentations_barcode_key")) {
    return { error: "Este código de barras ya está en uso." };
  }
  if (error?.message.includes("product_presentations_name_key")) return { error: "Ya hay una presentación con ese nombre." };
  if (error || !data) return { error: "No se pudo guardar la presentación." };
  updateProductPages(productId);
  return { success: "Presentación guardada." };
}

export async function removeProductPresentation(productId: string, presentationId: string): Promise<CatalogState> {
  const profile = await requireRole("owner");
  if (!profile.business_id || !uuid.safeParse(productId).success || !uuid.safeParse(presentationId).success) {
    return { error: "No se encontró la presentación." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("product_presentations").delete()
    .eq("id", presentationId).eq("product_id", productId).eq("business_id", profile.business_id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo quitar la presentación." };
  updateProductPages(productId);
  return { success: "Presentación retirada del catálogo." };
}

export async function restockProductPresentation(productId: string, _state: CatalogState, form: FormData): Promise<CatalogState> {
  await requireRole("owner");
  const input = z.object({
    stock_option: z.union([
      z.literal("unit").transform(() => ({ id: null, factor: 1 })),
      z.string().regex(/^[a-f0-9-]{36}:\d{1,10}$/i).transform((value, ctx) => {
        const [id, units] = value.split(":");
        const factor = Number(units);
        if (!uuid.safeParse(id).success || factor < 2 || factor > maxQuantity) {
          ctx.addIssue({ code: "custom", message: "Presentación inválida" });
          return z.NEVER;
        }
        return { id, factor };
      }),
    ]),
    count: z.coerce.number().int().positive().max(maxQuantity),
    reason: z.string().trim().min(3).max(250),
  }).safeParse(Object.fromEntries(form));
  if (!uuid.safeParse(productId).success || !input.success) return { error: "Selecciona una presentación, cantidad y motivo válidos." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("restock_product_presentation", {
    p_product_id: productId,
    p_presentation_id: input.data.stock_option.id,
    p_expected_factor: input.data.stock_option.factor,
    p_count: input.data.count,
    p_reason: input.data.reason,
  });
  if (error?.message.includes("PRESENTATION_CHANGED")) return { error: "La presentación cambió. Actualiza el producto antes de reponer." };
  if (error) return { error: "No se pudo agregar esa cantidad al inventario." };
  updateProductPages(productId);
  return { success: "Existencias agregadas." };
}
