"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { withdrawNotice } from "./actions";
import type { BusinessNotice } from "./types";

export function WithdrawNoticeButton({ notice }: { notice: BusinessNotice }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function withdraw() {
    setPending(true); setError("");
    try {
      const result = await withdrawNotice(notice.id, notice.revision);
      if (result.error) { setError(result.error); return; }
      dialog.current?.close(); router.refresh();
    } catch { setError("No se pudo retirar. Inténtalo nuevamente."); }
    finally { setPending(false); }
  }
  return <>
    <button className="min-h-11 rounded-xl border px-4 text-sm font-semibold text-red-700 dark:text-red-400" onClick={() => dialog.current?.showModal()} type="button">Retirar notificación</button>
    <dialog aria-labelledby={`${id}-title`} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/55" onCancel={event => { if (pending) event.preventDefault(); }} ref={dialog}>
      <h2 className="text-xl font-bold" id={`${id}-title`}>¿Retirar esta notificación?</h2><p className="mt-3 text-sm leading-6 text-muted">Dejará de mostrarse a los negocios. Su contenido y las confirmaciones se conservarán en el historial del administrador.</p>
      {error && <p className="mt-4 text-sm text-red-700 dark:text-red-400" role="alert">{error}</p>}
      <div className="mt-6 flex justify-end gap-2"><button className="min-h-11 rounded-xl border px-4 text-sm font-semibold" disabled={pending} onClick={() => dialog.current?.close()} type="button">Cancelar</button><button className="min-h-11 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} onClick={withdraw} type="button">{pending ? "Retirando…" : "Sí, retirar"}</button></div>
    </dialog>
  </>;
}
