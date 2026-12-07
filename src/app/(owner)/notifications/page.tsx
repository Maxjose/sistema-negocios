import Link from "next/link";
import { Bell } from "lucide-react";
import { z } from "zod";
import { getBusinessNotice, getNoticeInbox } from "@/features/notices/data";
import { ConfirmNoticeButton } from "@/features/notices/confirm-notice-button";
import { RefreshNoticesButton } from "@/features/notices/refresh-notices-button";
import { noticeDate, PRIORITY_LABELS } from "@/features/notices/types";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string; notice?: string }> }) {
  const params = await searchParams;
  const page = Math.max(1, Math.min(10000, Math.floor(Number(params.page) || 1)));
  const [inbox, selected] = await Promise.all([getNoticeInbox(20, (page - 1) * 20), params.notice && z.uuid().safeParse(params.notice).success ? getBusinessNotice(params.notice) : Promise.resolve(null)]);
  const items = selected ? [selected, ...inbox.items.filter(item => item.id !== selected.id)] : inbox.items;
  return <div className="mx-auto max-w-3xl">
    <p className="text-sm text-muted">Información del administrador para tu negocio</p>
    <div className="mt-1 flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold">Notificaciones</h2><RefreshNoticesButton /></div>
    <p className="mt-2 text-sm text-muted">{inbox.unread_count === 0 ? "No tienes notificaciones pendientes." : `${inbox.unread_count} ${inbox.unread_count === 1 ? "notificación pendiente" : "notificaciones pendientes"} de confirmar.`} Lee el mensaje completo antes de marcarlo como leído.</p>
    <div className="mt-6 space-y-4">
      {items.map(notice => {
        const expired = notice.expires_at !== null && new Date(notice.expires_at) <= new Date();
        return <article className="scroll-mt-6 rounded-2xl border bg-surface p-5 sm:p-6" id={`notice-${notice.id}`} key={`${notice.id}:${notice.revision}`}>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold"><span className={`rounded-full px-3 py-1 ${notice.priority === "urgent" ? "bg-red-500/10 text-red-700 dark:text-red-400" : notice.priority === "important" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : "bg-accent text-brand-strong"}`}>{PRIORITY_LABELS[notice.priority]}</span><span className="text-muted">{notice.published_at && noticeDate(notice.published_at)}</span>{expired && <span className="text-muted">Vencida</span>}</div>
          <h3 className="mt-3 break-words text-lg font-bold">{notice.title}</h3>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{notice.message}</p>
          <div className="mt-5">{notice.confirmed_at ? <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">Lectura confirmada · {noticeDate(notice.confirmed_at)}</p> : expired ? <p className="text-sm text-muted">Esta notificación ya no requiere confirmación.</p> : <ConfirmNoticeButton notice={notice} />}</div>
        </article>;
      })}
      {!items.length && <div className="rounded-2xl border bg-surface p-8 text-center"><Bell aria-hidden="true" className="mx-auto size-8 text-muted" /><p className="mt-3 font-semibold">No hay notificaciones en esta página.</p></div>}
    </div>
    <nav aria-label="Páginas de notificaciones" className="mt-6 flex justify-between text-sm font-semibold">{page > 1 ? <Link className="min-h-11 py-3 text-brand-strong" href={`/notifications?page=${page - 1}`}>Anterior</Link> : <span />}{page * 20 < inbox.total && <Link className="min-h-11 py-3 text-brand-strong" href={`/notifications?page=${page + 1}`}>Siguiente</Link>}</nav>
  </div>;
}
