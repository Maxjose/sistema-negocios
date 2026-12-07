import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getBusinesses } from "@/features/admin/data";
import { getAdminNotice } from "@/features/notices/data";
import { NoticeForm } from "@/features/notices/notice-form";
import { WithdrawNoticeButton } from "@/features/notices/withdraw-notice-button";
import { STATUS_LABELS, noticeDate } from "@/features/notices/types";

export default async function NoticeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [notice, businesses] = await Promise.all([getAdminNotice(id), getBusinesses()]);
  if (!notice) notFound();
  const targetIds = new Set(notice.notice_recipients.map(item => item.business_id));
  const recipients = businesses.filter(item => notice.audience === "all" || targetIds.has(item.id));
  const receipts = new Map(notice.notice_receipts.filter(item => item.revision === notice.revision).map(item => [item.business_id, item.confirmed_at]));
  return <div className="max-w-3xl"><Link className="text-sm font-semibold text-brand-strong" href="/admin/notices">← Notificaciones</Link><h2 className="mt-4 break-words text-2xl font-bold">{notice.title}</h2><p className="mt-2 text-sm text-muted">{STATUS_LABELS[notice.status]} · Versión {notice.revision}</p>
    {notice.status !== "withdrawn" ? <NoticeForm businesses={businesses.map(({ id, name, status }) => ({ id, name, status }))} key={`${notice.id}:${notice.revision}`} notice={notice} /> : <p className="mt-6 whitespace-pre-wrap break-words rounded-2xl border bg-surface p-5 text-sm leading-7">{notice.message}</p>}
    {notice.status !== "withdrawn" && <div className="mt-6"><WithdrawNoticeButton notice={notice} /></div>}
    <section className="mt-8 rounded-2xl border bg-surface p-5"><h3 className="font-bold">Confirmaciones de la versión actual</h3><p className="mt-2 text-sm text-muted">{receipts.size} de {recipients.length} negocio(s) confirmaron la lectura. Se registra una confirmación por negocio.</p><ul className="mt-4 divide-y">{recipients.map(business => <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={business.id}><span className="break-words font-semibold">{business.name}</span><span className="text-muted">{receipts.has(business.id) ? `Confirmada · ${noticeDate(receipts.get(business.id)!)}` : "Sin confirmación"}</span></li>)}</ul>{notice.notice_receipts.some(item => item.revision !== notice.revision) && <p className="mt-4 text-xs text-muted">Las confirmaciones de versiones anteriores se conservan en el registro de auditoría y en la base de datos.</p>}</section>
  </div>;
}
