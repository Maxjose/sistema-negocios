"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useNotifications } from "./notification-provider";

export function RefreshNoticesButton() {
  const router = useRouter();
  const { refresh } = useNotifications();
  const [pending, startTransition] = useTransition();
  return <button className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-surface px-4 text-sm font-semibold disabled:opacity-60" disabled={pending} onClick={() => startTransition(async () => { await refresh(); router.refresh(); })} type="button"><RefreshCw aria-hidden="true" className="size-4" />{pending ? "Actualizando…" : "Actualizar"}</button>;
}
