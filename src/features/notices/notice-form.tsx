"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveNotice, type NoticeState } from "./actions";
import { PRIORITY_LABELS, type AdminNotice, type NoticePriority } from "./types";

type Recipient = { id: string; name: string; status: string };
function localDate(date: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(date));
  const value = (type: string) => parts.find(part => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function NoticeForm({ businesses, notice }: { businesses: Recipient[]; notice?: AdminNotice }) {
  const [state, action, pending] = useActionState<NoticeState, FormData>(saveNotice, {});
  const [audience, setAudience] = useState(notice?.audience ?? "all");
  const [selected, setSelected] = useState(new Set(notice?.notice_recipients.map(item => item.business_id) ?? []));
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState({ title: "", message: "", priority: "info" as NoticePriority });
  const form = useRef<HTMLFormElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const router = useRouter();
  const published = notice?.status === "published";
  const visibleBusinesses = businesses.filter(item => item.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));

  useEffect(() => {
    if (state.id) { dialog.current?.close(); router.push(`/admin/notices/${state.id}`); router.refresh(); }
  }, [state.id, router]);

  function review() {
    if (!form.current?.reportValidity()) return;
    if (audience === "selected" && selected.size === 0) { form.current.querySelector<HTMLInputElement>('[type="search"]')?.focus(); return; }
    const data = new FormData(form.current);
    setPreview({ title: String(data.get("title")), message: String(data.get("message")), priority: data.get("priority") as NoticePriority });
    dialog.current?.showModal();
  }

  return <>
    <form action={action} className="mt-6 space-y-5" id={`${id}-form`} ref={form}>
      {notice && <><input name="id" type="hidden" value={notice.id} /><input name="revision" type="hidden" value={notice.revision} /></>}
      <label className="block"><span className="text-sm font-semibold">Título</span><input className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" defaultValue={notice?.title} maxLength={160} name="title" required /></label>
      <label className="block"><span className="text-sm font-semibold">Mensaje</span><textarea className="mt-2 min-h-40 w-full rounded-xl border bg-surface p-3" defaultValue={notice?.message} maxLength={5000} name="message" required rows={6} /><span className="text-xs text-muted">Texto sencillo, hasta 5.000 caracteres.</span></label>
      <div className="grid gap-5 sm:grid-cols-2">
        <label><span className="text-sm font-semibold">Prioridad</span><select className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" defaultValue={notice?.priority ?? "info"} name="priority">{Object.entries(PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label><span className="text-sm font-semibold">Fecha de vencimiento (opcional)</span><input className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" defaultValue={notice?.expires_at ? localDate(notice.expires_at) : ""} name="expires_date" type="date" /><span className="mt-1 block text-xs text-muted">Vence al finalizar ese día, hora de Caracas.</span></label>
      </div>
      <fieldset className="rounded-2xl border bg-surface p-4"><legend className="px-2 text-sm font-semibold">Destinatarios</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input checked={audience === "all"} name="audience" onChange={() => setAudience("all")} type="radio" value="all" /><span><strong>Todos los negocios</strong> · envío masivo</span></label>
        <p className="ml-6 text-xs text-muted">Incluye negocios nuevos mientras la notificación siga vigente.</p>
        <label className="mt-2 flex min-h-11 items-center gap-3 text-sm"><input checked={audience === "selected"} name="audience" onChange={() => setAudience("selected")} type="radio" value="selected" /><strong>Seleccionar negocios</strong></label>
        {audience === "selected" && <div className="mt-3">
          <input aria-label="Buscar negocio destinatario" className="h-11 w-full rounded-xl border bg-background px-3 text-sm" onChange={event => setSearch(event.target.value)} placeholder="Buscar negocio" type="search" value={search} />
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-semibold"><button className="min-h-10 text-brand-strong" onClick={() => setSelected(new Set(businesses.map(item => item.id)))} type="button">Marcar todos</button><button className="min-h-10 text-muted" onClick={() => setSelected(new Set())} type="button">Limpiar selección</button><span>{selected.size} seleccionado(s)</span></div>
          <div className="mt-2 max-h-64 overflow-y-auto rounded-xl border bg-background p-2">{visibleBusinesses.map(item => <label className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-accent" key={item.id}><input checked={selected.has(item.id)} onChange={event => setSelected(previous => { const next = new Set(previous); if (event.target.checked) next.add(item.id); else next.delete(item.id); return next; })} type="checkbox" /><span className="min-w-0 break-words">{item.name}{item.status !== "active" && <span className="ml-2 text-xs text-muted">Inactivo</span>}</span></label>)}{!visibleBusinesses.length && <p className="p-3 text-sm text-muted">No hay negocios que coincidan.</p>}</div>
          {selected.size === 0 && <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">Selecciona al menos un negocio.</p>}
          {[...selected].map(businessId => <input key={businessId} name="business_ids" type="hidden" value={businessId} />)}
        </div>}
      </fieldset>
      <p className="text-xs leading-5 text-muted">Informativas: bandeja del perfil. Importantes: también una franja visible. Urgentes: también una ventana al entrar, fuera del registro de ventas. Todas requieren confirmación para marcarse como leídas.</p>
      {published && <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">Guardar una corrección crea una nueva versión que los negocios deberán confirmar. Las confirmaciones anteriores se conservan.</p>}
      {state.error && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{state.error}</p>}
      <div className="flex flex-wrap gap-3">
        {!published && <button className="min-h-11 rounded-xl border bg-surface px-4 text-sm font-semibold disabled:opacity-60" disabled={pending} name="intent" type="submit" value="draft">Guardar borrador</button>}
        <button className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} onClick={review} type="button">{pending ? "Guardando…" : published ? "Revisar y publicar cambios" : "Revisar y publicar"}</button>
      </div>
    </form>
    <dialog aria-labelledby={`${id}-preview-title`} className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-sm" onCancel={event => { if (pending) event.preventDefault(); }} ref={dialog}>
      <h2 className="text-xl font-bold" id={`${id}-preview-title`}>Revisar notificación</h2>
      <p className="mt-2 text-sm text-muted">{PRIORITY_LABELS[preview.priority]} · {audience === "all" ? "Todos los negocios" : `${selected.size} negocio(s) seleccionado(s)`}</p>
      <h3 className="mt-5 break-words text-lg font-bold">{preview.title}</h3><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{preview.message}</p>
      {state.error && <p className="mt-4 text-sm text-red-700 dark:text-red-400" role="alert">{state.error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-2"><button className="min-h-11 rounded-xl border px-4 text-sm font-semibold disabled:opacity-60" disabled={pending} onClick={() => dialog.current?.close()} type="button">Volver a editar</button><button className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} form={`${id}-form`} name="intent" type="submit" value="publish">{pending ? "Publicando…" : "Publicar notificación"}</button></div>
    </dialog>
  </>;
}
