import "server-only";
import { cache } from "react";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { EMPTY_INBOX, type AdminNotice, type NoticeInbox } from "./types";

async function loadInbox(limit: number, offset: number): Promise<NoticeInbox> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_business_notices", { p_limit: limit, p_offset: offset });
  if (error) throw new Error("No se pudieron cargar las notificaciones.");
  return data as NoticeInbox;
}

export const getNoticeInbox = cache(async (limit = 20, offset = 0): Promise<NoticeInbox> => {
  await requireRole("owner");
  return loadInbox(limit, offset);
});

export const getNoticeSummary = cache(async (): Promise<NoticeInbox> => {
  await requireRole("owner");
  try { return await loadInbox(0, 0); }
  catch {
    console.error("No se pudo cargar el resumen de notificaciones. Se reintentará desde el cliente.");
    return EMPTY_INBOX;
  }
});

export async function getAdminNotices(page = 1) {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error, count } = await supabase.from("business_notices")
    .select("*,notice_recipients(business_id),notice_receipts(business_id,revision,confirmed_at)", { count: "exact" })
    .order("created_at", { ascending: false }).range((page - 1) * 20, page * 20 - 1);
  if (error) throw new Error("No se pudieron cargar los avisos.");
  return { items: (data ?? []) as AdminNotice[], total: count ?? 0 };
}

export async function getAdminNotice(id: string) {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase.from("business_notices")
    .select("*,notice_recipients(business_id),notice_receipts(business_id,revision,confirmed_at)").eq("id", id).maybeSingle();
  if (error) throw new Error("No se pudo cargar el aviso.");
  return data as AdminNotice | null;
}

export async function getBusinessNotice(id: string) {
  const profile = await requireRole("owner");
  const supabase = await createClient();
  const { data, error } = await supabase.from("business_notices").select("*").eq("id", id).eq("status", "published").maybeSingle();
  if (error) throw new Error("No se pudo cargar la notificación.");
  if (!data) return null;
  const { data: receipt, error: receiptError } = await supabase.from("notice_receipts").select("confirmed_at")
    .eq("notice_id", id).eq("business_id", profile.business_id).eq("revision", data.revision).maybeSingle();
  if (receiptError) throw new Error("No se pudo cargar la confirmación.");
  return { ...data, confirmed_at: receipt?.confirmed_at ?? null } as NoticeInbox["items"][number];
}
