"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Coins, RefreshCw, Settings2, ShieldCheck, Tags, Users } from "lucide-react";
import { cn } from "@/lib/utils";

type SettingsTab = "general" | "currencies" | "security" | "pricing" | "updates" | "team";

function revealSelectedTab(list: HTMLDivElement, behavior: ScrollBehavior) {
  const selected = list.querySelector<HTMLButtonElement>('[aria-selected="true"]');
  if (!selected || list.scrollWidth <= list.clientWidth) return;
  const left = selected.offsetLeft - list.offsetLeft - (list.clientWidth - selected.offsetWidth) / 2;
  list.scrollTo({ left, behavior });
}

export function SettingsTabs({ general, currencies, security, pricing, updates, team }: { general: ReactNode; currencies?: ReactNode; security: ReactNode; pricing: ReactNode; updates: ReactNode; team: ReactNode }) {
  const searchParams = useSearchParams();
  const id = useId();
  const tabList = useRef<HTMLDivElement>(null);
  const firstScroll = useRef(true);
  const [edges, setEdges] = useState({ left: false, right: false });
  const hasCurrencies = currencies !== undefined;
  const requestedTab = searchParams.get("tab");
  const activeTab: SettingsTab = requestedTab === "team" ? "team" : requestedTab === "updates" ? "updates" : requestedTab === "pricing" ? "pricing" : requestedTab === "security" ? "security" : requestedTab === "currencies" && currencies ? "currencies" : "general";
  const sections = [
    { id: "general" as const, label: "General", icon: Settings2 },
    ...(currencies ? [{ id: "currencies" as const, label: "Monedas", icon: Coins }] : []),
    { id: "pricing" as const, label: "Precios", icon: Tags },
    { id: "team" as const, label: "Equipo", icon: Users },
    { id: "security" as const, label: "Seguridad", icon: ShieldCheck },
    { id: "updates" as const, label: "Actualizaciones", icon: RefreshCw },
  ];

  useEffect(() => {
    const list = tabList.current;
    if (!list) return;
    function updateEdges() {
      if (!list) return;
      const left = list.scrollLeft > 2;
      const right = list.scrollWidth - list.clientWidth - list.scrollLeft > 2;
      setEdges((previous) => previous.left === left && previous.right === right ? previous : { left, right });
    }
    const observer = new ResizeObserver(() => {
      revealSelectedTab(list, "auto");
      updateEdges();
    });
    observer.observe(list);
    list.addEventListener("scroll", updateEdges, { passive: true });
    const frame = requestAnimationFrame(updateEdges);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      list.removeEventListener("scroll", updateEdges);
    };
  }, [hasCurrencies]);

  useEffect(() => {
    const list = tabList.current;
    if (!list) return;
    const frame = requestAnimationFrame(() => {
      revealSelectedTab(list, firstScroll.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
      firstScroll.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [activeTab]);

  function selectTab(tab: SettingsTab) {
    if (tab === activeTab) return;
    const url = new URL(window.location.href);
    if (tab === "general") url.searchParams.delete("tab");
    else url.searchParams.set("tab", tab);
    window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % sections.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + sections.length) % sections.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = sections.length - 1;
    else return;
    event.preventDefault();
    selectTab(sections[nextIndex].id);
    const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[nextIndex].focus({ preventScroll: true });
  }

  return (
    <>
      <div className="relative mt-6 rounded-2xl border bg-surface">
      <div aria-label="Secciones de configuración" className="flex gap-2 overflow-x-auto overscroll-x-contain rounded-2xl p-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible" ref={tabList} role="tablist">
        {sections.map(({ id: tab, label, icon: Icon }, index) => (
          <button
            aria-controls={`${id}-${tab}-panel`}
            aria-selected={activeTab === tab}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transition-none",
              activeTab === tab ? "bg-accent text-brand-strong" : "text-muted hover:bg-background hover:text-foreground",
            )}
            id={`${id}-${tab}-tab`}
            key={tab}
            onClick={() => selectTab(tab)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            role="tab"
            tabIndex={activeTab === tab ? 0 : -1}
            type="button"
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            {label}
          </button>
        ))}
      </div>
      <div aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 left-0 w-8 rounded-l-2xl bg-gradient-to-r from-surface to-transparent transition-opacity motion-reduce:transition-none sm:hidden", edges.left ? "opacity-100" : "opacity-0")} />
      <div aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-2xl bg-gradient-to-l from-surface to-transparent transition-opacity motion-reduce:transition-none sm:hidden", edges.right ? "opacity-100" : "opacity-0")} />
      </div>
      <div aria-labelledby={`${id}-general-tab`} hidden={activeTab !== "general"} id={`${id}-general-panel`} role="tabpanel" tabIndex={0}>
        {general}
      </div>
      {currencies && (
        <div aria-labelledby={`${id}-currencies-tab`} hidden={activeTab !== "currencies"} id={`${id}-currencies-panel`} role="tabpanel" tabIndex={0}>
          {currencies}
        </div>
      )}
      <div aria-labelledby={`${id}-security-tab`} hidden={activeTab !== "security"} id={`${id}-security-panel`} role="tabpanel" tabIndex={0}>
        {security}
      </div>
      <div aria-labelledby={`${id}-pricing-tab`} hidden={activeTab !== "pricing"} id={`${id}-pricing-panel`} role="tabpanel" tabIndex={0}>
        {pricing}
      </div>
      <div aria-labelledby={`${id}-updates-tab`} hidden={activeTab !== "updates"} id={`${id}-updates-panel`} role="tabpanel" tabIndex={0}>
        {updates}
      </div>
      <div aria-labelledby={`${id}-team-tab`} hidden={activeTab !== "team"} id={`${id}-team-panel`} role="tabpanel" tabIndex={0}>
        {team}
      </div>
    </>
  );
}
