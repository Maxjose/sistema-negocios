"use client";

import { Download, Share, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useAppInstall } from "./install-provider";

type InstallPlatform = "ios" | "android" | "desktop";

function installPlatform(): InstallPlatform {
  const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "desktop";
}

export function InstallButton({ compactOnMobile = false }: { compactOnMobile?: boolean }) {
  const { installed, requestInstall } = useAppInstall();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [platform, setPlatform] = useState<InstallPlatform>("desktop");
  const [busy, setBusy] = useState(false);

  async function install() {
    const currentPlatform = installPlatform();
    setPlatform(currentPlatform);
    if (currentPlatform !== "ios") {
      setBusy(true);
      const result = await requestInstall();
      setBusy(false);
      if (result !== "unavailable") return;
    }
    dialog.current?.showModal();
  }

  if (installed) return null;

  return <>
    <button aria-label="Instalar aplicación" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border bg-surface px-2.5 text-xs font-semibold text-muted transition hover:bg-accent hover:text-brand disabled:opacity-60 sm:px-3 sm:text-sm" disabled={busy} onClick={install} type="button">
      <Download aria-hidden="true" className="size-4" /><span className={compactOnMobile ? "hidden sm:inline" : undefined}>{busy ? "Abriendo…" : "Instalar"}</span>
    </button>
    <dialog aria-describedby={`${id}-description`} aria-labelledby={`${id}-title`} className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-3xl border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-sm" onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }} ref={dialog}>
      <div className="flex items-start justify-between gap-3">
        <div className="grid size-11 place-items-center rounded-2xl bg-accent text-brand-strong"><Download aria-hidden="true" className="size-5" /></div>
        <button aria-label="Cerrar instrucciones" className="grid size-10 place-items-center rounded-xl text-muted hover:bg-accent" onClick={() => dialog.current?.close()} type="button"><X aria-hidden="true" className="size-5" /></button>
      </div>
      <h2 className="mt-4 text-xl font-bold" id={`${id}-title`}>Instalar Monii App</h2>
      <p className="mt-2 text-sm text-muted" id={`${id}-description`}>Accede a tu negocio desde el icono de la aplicación.</p>
      {platform === "ios" ? <ol className="mt-5 space-y-3 text-sm leading-6">
        <li><strong>1.</strong> Abre esta página en <strong>Safari</strong>.</li>
        <li><strong>2.</strong> Toca <Share aria-hidden="true" className="inline size-4 align-text-bottom text-brand-strong" /> <strong>Compartir</strong> y luego <strong>Añadir a pantalla de inicio</strong>.</li>
        <li><strong>3.</strong> Si aparece, activa <strong>Abrir como app web</strong> y toca <strong>Añadir</strong>.</li>
      </ol> : <p className="mt-5 text-sm leading-6">{platform === "android" ? <>En <strong>Chrome</strong>, abre el menú <strong>⋮</strong>, toca <strong>Instalar aplicación</strong> o <strong>Añadir a la pantalla de inicio</strong> y confirma.</> : <>En <strong>Chrome</strong>, abre el menú <strong>⋮</strong> y busca <strong>Instalar Monii App</strong>. Puede estar dentro de <strong>Transmitir, guardar y compartir</strong>.</>}</p>}
      <button className="mt-6 min-h-11 w-full rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:opacity-90" onClick={() => dialog.current?.close()} type="button">Entendido</button>
    </dialog>
  </>;
}
