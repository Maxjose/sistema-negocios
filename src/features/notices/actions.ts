"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type NoticeState = { error?: string; success?: string; id?: string };
const noticeSchema = z.object({
  id: z.uuid().nullable(), revision: z.number().int().positive().nullable(),
  title: z.string().trim().min(1).max(160), message: z.string().trim().min(1).max(5000),
  priority: z.enum(["info", "important", "urgent"]), audience: z.enum(["all", "selected"]),
  businesses: z.array(z.uuid()).max(10000), publish: z.boolean(),
  expires: z.iso.date().nullable(),
}).refine(value => value.audience === "all" || value.businesses.length > 0);

function noticeError(message: string) {
  if (message.includes("NOTICE_CHANGED")) return "La notificación cambió. Recarga y lee su versión actual antes de confirmar.";
  if (message.includes("NOTICE_NOT_AVAILABLE")) return "Esta notificación venció o fue retirada. Recarga la página.";
  if (message.includes("INVALID_NOTICE")) return "Revisa el contenido y la fecha de vencimiento.";
  if (message.includes("INVALID_RECIPIENTS")) return "Selecciona al menos un negocio válido.";
  return "No se pudo guardar el cambio. Inténtalo nuevamente.";
}

export async function saveNotice(_state: NoticeState, formData: FormData): Promise<NoticeState> {
  await requireRole("super_admin");
  const audience = String(formData.get("audience"));
  const parsed = noticeSchema.safeParse({
    id: formData.get("id") || null, revision: formData.get("revision") ? Number(formData.get("revision")) : null,
    title: formData.get("title"), message: formData.get("message"), priority: formData.get("priority"), audience,
    businesses: audience === "all" ? [] : [...new Set(formData.getAll("business_ids").map(String))],
    publish: formData.get("intent") === "publish", expires: formData.get("expires_date") || null,
  });
  if (!parsed.success) return { error: "Completa el título y el mensaje, y revisa los destinatarios y la fecha." };
  const value = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_business_notice", {
    p_id: value.id, p_expected_revision: value.revision, p_title: value.title, p_message: value.message,
    p_priority: value.priority, p_audience: value.audience, p_business_ids: value.businesses,
    p_publish: value.publish, p_expires_at: value.expires ? `${value.expires}T23:59:59-04:00` : null,
  });
  if (error) return { error: noticeError(error.message) };
  revalidatePath("/admin/notices", "layout");
  revalidatePath("/", "layout");
  return { id: String(data), success: value.publish ? "Notificación publicada." : "Borrador guardado." };
}

export async function confirmNotice(id: string, revision: number): Promise<NoticeState> {
  await requireRole("owner");
  if (!z.uuid().safeParse(id).success || !z.number().int().positive().safeParse(revision).success) return { error: "Notificación inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_business_notice", { p_id: id, p_revision: revision });
  if (error) return { error: noticeError(error.message) };
  revalidatePath("/", "layout");
  return { success: "Notificación confirmada como leída." };
}

export async function withdrawNotice(id: string, revision: number): Promise<NoticeState> {
  await requireRole("super_admin");
  if (!z.uuid().safeParse(id).success || !z.number().int().positive().safeParse(revision).success) return { error: "Notificación inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_business_notice", { p_id: id, p_revision: revision });
  if (error) return { error: noticeError(error.message) };
  revalidatePath("/", "layout");
  return { success: "Notificación retirada." };
}
