"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { EMPTY_INBOX, type NoticeInbox } from "./types";

const NotificationContext = createContext<{ inbox: NoticeInbox; scope: string; refresh: () => Promise<void> }>({ inbox: EMPTY_INBOX, scope: "", refresh: async () => {} });

export function NotificationProvider({ children, initialInbox, enabled, scope }: { children: ReactNode; initialInbox: NoticeInbox; enabled: boolean; scope: string }) {
  const [live, setLive] = useState<{ source: NoticeInbox; inbox: NoticeInbox } | null>(null);
  const inFlight = useRef(false);
  const router = useRouter();
  const pathname = usePathname();
  const inbox = live?.source === initialInbox ? live.inbox : initialInbox;
  const refresh = useCallback(async () => {
    if (!enabled || document.visibilityState === "hidden" || inFlight.current) return;
    inFlight.current = true;
    try {
      const response = await fetch("/api/notices", { cache: "no-store" });
      if (response.ok) {
        const next = await response.json() as NoticeInbox;
        setLive({ source: initialInbox, inbox: next });
        if (pathname === "/notifications" && (next.total !== inbox.total || next.unread_count !== inbox.unread_count)) router.refresh();
      }
      else if (response.status === 403) setLive({ source: initialInbox, inbox: EMPTY_INBOX });
    } catch {
      // Keep the last known summary during a temporary connection failure.
    } finally { inFlight.current = false; }
  }, [enabled, initialInbox, pathname, router, inbox.total, inbox.unread_count]);

  useEffect(() => {
    if (!enabled) return;
    const update = () => { void refresh(); };
    const timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [enabled, refresh]);

  const value = useMemo(() => ({ inbox, scope, refresh }), [inbox, scope, refresh]);
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() { return useContext(NotificationContext); }
