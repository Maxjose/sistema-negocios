"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef } from "react";
import { AlertTriangle } from "lucide-react";
import { ConfirmNoticeButton } from "./confirm-notice-button";
import { useNotifications } from "./notification-provider";

export function NotificationAlerts() {
  const { inbox, scope } = useNotifications();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const dismissed = useRef(new Set<string>());
  const id = useId();
  const urgent = inbox.urgent;
  const key = urgent ? `${scope}:${urgent.id}:${urgent.revision}` : "";
  const suppressed = pathname === "/sales/new" || pathname === "/notifications";

  function dismiss() {
    dismissed.current.add(key);
    try { sessionStorage.setItem(`notice-seen:${key}`, "1"); } catch { /* Session memory remains available. */ }
    dialog.current?.close();
  }

  useEffect(() => {
    const modal = dialog.current;
    if (!modal || !urgent || suppressed) { modal?.close(); return; }
    let seen = dismissed.current.has(key);
    try { seen ||= sessionStorage.getItem(`notice-seen:${key}`) === "1"; } catch { /* Storage may be disabled. */ }
    if (seen) modal.close();
    else if (!modal.open) modal.showModal();
  }, [key, urgent, suppressed]);

  return <>
    {!suppressed && inbox.important && <aside aria-label="Notificación importante" className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
      <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0"><p className="break-words font-semibold">{inbox.important.title}</p><p className="mt-1 line-clamp-2 break-words text-sm text-muted">{inbox.important.message}</p><Link className="mt-2 inline-flex min-h-9 items-center text-sm font-semibold text-brand-strong underline" href={`/notifications?notice=${inbox.important.id}`}>Leer notificación</Link></div>
    </aside>}
    {urgent && <dialog aria-describedby={`${id}-message`} aria-labelledby={`${id}-title`} className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-sm" onCancel={dismiss} ref={dialog}>
      <p className="text-sm font-bold text-red-700 dark:text-red-400">Notificación urgente</p>
      <h2 className="mt-2 break-words text-xl font-bold" id={`${id}-title`}>{urgent.title}</h2>
      <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6" id={`${id}-message`}>{urgent.message}</p>
      <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
        <button className="min-h-11 rounded-xl border px-4 text-sm font-semibold" onClick={dismiss} type="button">Leer más tarde</button>
        <ConfirmNoticeButton key={key} notice={urgent} onConfirmed={() => dialog.current?.close()} />
      </div>
      <p className="mt-3 text-xs text-muted">Puedes volver a consultarla en Perfil → Notificaciones.</p>
    </dialog>}
  </>;
}
