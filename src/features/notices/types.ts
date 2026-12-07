export type NoticePriority = "info" | "important" | "urgent";
export type BusinessNotice = {
  id: string;
  title: string;
  message: string;
  priority: NoticePriority;
  audience: "all" | "selected";
  status: "draft" | "published" | "withdrawn";
  revision: number;
  created_at: string;
  published_at: string | null;
  expires_at: string | null;
  confirmed_at?: string | null;
};
export type NoticeInbox = { items: BusinessNotice[]; total: number; unread_count: number; urgent: BusinessNotice | null; important: BusinessNotice | null };
export type AdminNotice = BusinessNotice & {
  notice_recipients: { business_id: string }[];
  notice_receipts: { business_id: string; revision: number; confirmed_at: string }[];
};
export const EMPTY_INBOX: NoticeInbox = { items: [], total: 0, unread_count: 0, urgent: null, important: null };
export const PRIORITY_LABELS: Record<NoticePriority, string> = { info: "Informativa", important: "Importante", urgent: "Urgente" };
export const STATUS_LABELS = { draft: "Borrador", published: "Publicada", withdrawn: "Retirada" };
export function noticeDate(date: string) {
  return new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", dateStyle: "medium", timeStyle: "short" }).format(new Date(date));
}
