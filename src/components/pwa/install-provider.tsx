"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type InstallResult = "accepted" | "dismissed" | "unavailable";
const InstallContext = createContext<{ installed: boolean; requestInstall: () => Promise<InstallResult> } | null>(null);

// Keep the browser's single-use event across login and client-side navigation.
export function InstallProvider({ children }: { children: ReactNode }) {
  const promptEvent = useRef<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const updateDisplayMode = () => setInstalled(displayMode.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    const onPrompt = (event: Event) => {
      event.preventDefault();
      promptEvent.current = event as InstallPromptEvent;
    };
    const onInstalled = () => {
      promptEvent.current = null;
      setInstalled(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    displayMode.addEventListener("change", updateDisplayMode);
    const frame = requestAnimationFrame(updateDisplayMode);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      displayMode.removeEventListener("change", updateDisplayMode);
    };
  }, []);

  const requestInstall = useCallback(async (): Promise<InstallResult> => {
    const event = promptEvent.current;
    if (!event) return "unavailable";
    promptEvent.current = null;
    try {
      // Call before awaiting anything to retain the button's user activation.
      await event.prompt();
      return (await event.userChoice).outcome;
    } catch {
      return "unavailable";
    }
  }, []);

  const value = useMemo(() => ({ installed, requestInstall }), [installed, requestInstall]);
  return <InstallContext.Provider value={value}>{children}</InstallContext.Provider>;
}

export function useAppInstall() {
  const context = useContext(InstallContext);
  if (!context) throw new Error("InstallButton requires InstallProvider.");
  return context;
}
