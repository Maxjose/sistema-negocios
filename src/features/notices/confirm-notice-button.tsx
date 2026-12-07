"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { confirmNotice } from "./actions";
import { useNotifications } from "./notification-provider";
import type { BusinessNotice } from "./types";

export function ConfirmNoticeButton({ notice, onConfirmed }: { notice: BusinessNotice; onConfirmed?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const router = useRouter();
  const { refresh } = useNotifications();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  async function confirm() {
    setPending(true); setError("");
    try {
      const result = await confirmNotice(notice.id, notice.revision);
      if (result.error) { setError(result.error); return; }
      setConfirmed(true);
      dialog.current?.close();
      onConfirmed?.();
      await refresh();
      router.refresh();
    } catch { setError("No se pudo confirmar. Revisa tu conexión e inténtalo nuevamente."); }
    finally { setPending(false); }
  }

  if (confirmed || notice.confirmed_at) return <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400" role="status">Lectura confirmada</span>;
  return <>
    <button className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:opacity-90" onClick={() => { setError(""); dialog.current?.showModal(); }} type="button">Marcar como leída</button>
    <dialog aria-describedby={`${id}-description`} aria-labelledby={`${id}-title`} className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm" onCancel={event => { if (pending) event.preventDefault(); }} ref={dialog}>
      <h2 className="text-xl font-bold" id={`${id}-title`}>Confirmar lectura</h2>
      <p className="mt-3 text-sm leading-6 text-muted" id={`${id}-description`}>¿Confirmas que ya leíste esta notificación? Se registrará tu confirmación para el negocio.</p>
      <p className="mt-4 break-words rounded-xl bg-accent p-3 font-semibold">{notice.title}</p>
      {error && <p className="mt-4 text-sm text-red-700 dark:text-red-400" role="alert">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button className="min-h-11 rounded-xl border px-4 text-sm font-semibold disabled:opacity-60" disabled={pending} onClick={() => dialog.current?.close()} type="button">Volver a leer</button>
        <button className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} onClick={confirm} type="button">{pending ? "Confirmando…" : "Sí, ya la leí"}</button>
      </div>
    </dialog>
  </>;
}
