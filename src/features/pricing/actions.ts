"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { MAX_MARKUP_PERCENT } from "./calculation";

export type PricingState = { error?: string; success?: string };
export async function updateGlobalMarkup(_state: PricingState, formData: FormData): Promise<PricingState> {
  await requireRole("owner");
  const raw = String(formData.get("global_markup_percent") ?? "").trim();
  const percent = z.number().min(0).max(MAX_MARKUP_PERCENT).multipleOf(0.01).safeParse(raw ? Number(raw) : NaN);
  if (!percent.success) return { error: "Introduce un porcentaje entre 0 y 10.000, con hasta dos decimales." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_global_markup", { p_percent: percent.data });
  if (error) {
    if (error.code === "40P01") return { error: "Otro cambio de productos coincidió con esta actualización. Vuelve a guardar; no se aplicaron cambios parciales." };
    return { error: "No se pudo actualizar el porcentaje. Revisa el valor y vuelve a intentarlo." };
  }
  revalidatePath("/settings");
  revalidatePath("/products", "layout");
  revalidatePath("/sales/new");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  return { success: "Porcentaje guardado. Los productos vinculados ya tienen su nuevo precio." };
}
