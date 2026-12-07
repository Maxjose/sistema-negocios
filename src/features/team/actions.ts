"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type TeamState = { error?: string; success?: string };
const memberSchema = z.object({ full_name: z.string().trim().min(2).max(100), can_discount: z.boolean(), can_credit: z.boolean() });
const createSchema = memberSchema.extend({ email: z.email().max(254), password: z.string().min(12).max(128) });
function fields(form: FormData) {
  return { full_name: form.get("full_name"), can_discount: form.get("can_discount") === "on", can_credit: form.get("can_credit") === "on" };
}

export async function createTeamMember(_state: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireRole("owner");
  const parsed = createSchema.safeParse({ ...fields(form), email: String(form.get("email") ?? "").trim().toLowerCase(), password: form.get("password") });
  if (!parsed.success) return { error: "Revisa el nombre, correo y contraseña temporal (mínimo 12 caracteres)." };
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({ email: parsed.data.email, password: parsed.data.password, email_confirm: true });
  if (error || !data.user) return { error: "No se pudo crear la cuenta. Verifica que el correo no esté registrado." };
  const { error: profileError } = await admin.rpc("register_team_member", {
    p_actor: actor.id, p_id: data.user.id, p_name: parsed.data.full_name,
    p_discount: parsed.data.can_discount, p_credit: parsed.data.can_credit,
  });
  if (profileError) {
    // Only clean up the brand-new orphan account; never delete an existing user.
    const { error: cleanupError } = await admin.auth.admin.deleteUser(data.user.id);
    if (cleanupError) console.error("Team account cleanup failed", { code: cleanupError.code });
    return { error: "No se pudo vincular el vendedor al negocio. Inténtalo nuevamente." };
  }
  revalidatePath("/settings");
  return { success: "Vendedor creado. Comparte su correo y contraseña temporal; deberá cambiarla al ingresar." };
}

export async function updateTeamMember(id: string, _state: TeamState, form: FormData): Promise<TeamState> {
  await requireRole("owner");
  const parsed = memberSchema.safeParse(fields(form));
  if (!z.uuid().safeParse(id).success || !parsed.success) return { error: "Revisa los datos del vendedor." };
  const { error } = await (await createClient()).rpc("update_team_member", {
    p_id: id, p_name: parsed.data.full_name, p_active: form.get("active") === "on",
    p_discount: parsed.data.can_discount, p_credit: parsed.data.can_credit,
  });
  if (error) return { error: "No se pudo actualizar el vendedor. Revisa tu acceso e inténtalo nuevamente." };
  revalidatePath("/settings");
  revalidatePath("/sales");
  return { success: "Vendedor actualizado." };
}

export async function updateBusinessSeller(businessId: string, id: string, _state: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireRole("super_admin");
  if (actor.must_change_password) return { error: "Cambia tu contraseña inicial antes de gestionar el equipo." };

  const parsed = memberSchema.safeParse(fields(form));
  if (!z.uuid().safeParse(businessId).success || !z.uuid().safeParse(id).success || !parsed.success) {
    return { error: "Revisa los datos del vendedor." };
  }

  const { error } = await (await createClient()).rpc("admin_update_business_seller", {
    p_business_id: businessId,
    p_id: id,
    p_name: parsed.data.full_name,
    p_active: form.get("active") === "on",
    p_discount: parsed.data.can_discount,
    p_credit: parsed.data.can_credit,
  });
  if (error) return { error: error.message === "MEMBER_NOT_FOUND" ? "El vendedor ya no pertenece a este negocio." : "No se pudo actualizar el vendedor." };

  revalidatePath(`/admin/businesses/${businessId}`);
  revalidatePath("/settings");
  revalidatePath("/sales");
  return { success: "Vendedor actualizado." };
}
