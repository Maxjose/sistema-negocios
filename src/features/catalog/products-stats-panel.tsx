"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, useSyncExternalStore, type ReactNode } from "react";

const defaultExpanded = () => true;
// React reads the stored preference after hydrating the server-rendered default.
const subscribeToHydration = () => () => {};

export function ProductsStatsPanel({ children, scope, subtitle, summary, title }: {
  children: ReactNode;
  scope: string;
  subtitle: string;
  summary: string;
  title: string;
}) {
  const panelId = useId();
  const storageKey = `monii:products:stats-expanded:v1:${scope}`;
  const storedExpanded = useSyncExternalStore(subscribeToHydration, () => {
    try {
      return localStorage.getItem(storageKey) !== "0";
    } catch {
      return defaultExpanded();
    }
  }, defaultExpanded);
  const [expandedOverride, setExpandedOverride] = useState<boolean>();
  const expanded = expandedOverride ?? storedExpanded;

  function toggle() {
    const next = !expanded;
    setExpandedOverride(next);
    try {
      localStorage.setItem(storageKey, next ? "1" : "0");
    } catch {
      // Keep the control usable when the browser blocks local storage.
    }
  }

  return (
    <section aria-labelledby={`${panelId}-title`} className="mt-4 rounded-2xl border bg-surface">
      <h3>
        <button
          aria-controls={panelId}
          aria-describedby={`${panelId}-summary`}
          aria-expanded={expanded}
          aria-labelledby={`${panelId}-title`}
          data-no-press=""
          className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition-colors hover:bg-background active:bg-background focus-visible:outline-2 focus-visible:outline-brand sm:px-5"
          onClick={toggle}
          type="button"
        >
          <span className="flex min-w-0 flex-col gap-x-3 gap-y-0.5 sm:flex-row sm:items-center">
            <span className="font-semibold" id={`${panelId}-title`}>{title}</span>
            <span className="text-xs font-normal text-muted" id={`${panelId}-summary`}>
              {expanded ? subtitle : summary}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`size-5 shrink-0 text-muted motion-safe:transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </button>
      </h3>
      <div
        aria-hidden={!expanded}
        className={`grid motion-safe:transition-[grid-template-rows] ${expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
        id={panelId}
        inert={!expanded}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="border-t px-4 py-4 sm:px-5">{children}</div>
        </div>
      </div>
    </section>
  );
}
