import Link from "next/link";
import { getAdminNotices } from "@/features/notices/data";
import { PRIORITY_LABELS, STATUS_LABELS, noticeDate } from "@/features/notices/types";

export default async function AdminNoticesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const params = await searchParams;
  const page = Math.max(1, Math.min(10000, Math.floor(Number(params.page) || 1)));
  const { items, total } = await getAdminNotices(page);
  return <div className="max-w-4xl"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-sm text-muted">Comunicación con los negocios</p><h2 className="mt-1 text-2xl font-bold">Notificaciones</h2></div><Link className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 text-sm font-semibold text-white" href="/admin/notices/new">Crear notificación</Link></div>
    <div className="mt-6 space-y-3">{items.map(notice => <Link className="block rounded-2xl border bg-surface p-5 transition hover:border-brand" href={`/admin/notices/${notice.id}`} key={notice.id}><div className="flex flex-wrap gap-2 text-xs font-semibold text-muted"><span>{STATUS_LABELS[notice.status]}</span><span>· {PRIORITY_LABELS[notice.priority]}</span><span>· {noticeDate(notice.created_at)}</span></div><h3 className="mt-2 break-words font-bold">{notice.title}</h3><p className="mt-2 text-sm text-muted">{notice.audience === "all" ? "Todos los negocios" : `${notice.notice_recipients.length} negocio(s)`} · {notice.notice_receipts.filter(receipt => receipt.revision === notice.revision).length} lectura(s) confirmada(s)</p></Link>)}{!items.length && <p className="rounded-2xl border bg-surface p-8 text-center text-muted">No hay notificaciones en esta página.</p>}</div>
    <nav aria-label="Páginas de avisos" className="mt-6 flex justify-between text-sm font-semibold">{page > 1 ? <Link className="min-h-11 py-3 text-brand-strong" href={`/admin/notices?page=${page - 1}`}>Anterior</Link> : <span />}{page * 20 < total && <Link className="min-h-11 py-3 text-brand-strong" href={`/admin/notices?page=${page + 1}`}>Siguiente</Link>}</nav>
  </div>;
}
