"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, Boxes, ChartNoAxesCombined, ChevronDown, CircleDollarSign, Grid2X2, LayoutDashboard, LogOut, MessageSquare, PanelLeftClose, PanelLeftOpen, ReceiptText, Settings, ShoppingCart, Store, UserCircle, Truck, UserRound, Users, X } from "lucide-react";
import { BrandMark } from "@/components/brand/brand-mark";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { InstallButton } from "@/components/pwa/install-button";
import { logout } from "@/features/auth/actions";
import { cn } from "@/lib/utils";
import type { AccentTheme } from "@/features/catalog/types";
import { NotificationProvider, useNotifications } from "@/features/notices/notification-provider";
import { NotificationAlerts } from "@/features/notices/notification-alerts";
import { EMPTY_INBOX, type NoticeInbox } from "@/features/notices/types";

type AppShellProps = { accentTheme?: AccentTheme; children: React.ReactNode; enableCredits?: boolean; enableCustomers?: boolean; enableSuppliers?: boolean; exchangeRate?: React.ReactNode; notificationInbox?: NoticeInbox; notificationScope?: string; planDaysRemaining?: number | null; planTier?: "free" | "basic" | "premium" | "unlimited"; role: "owner" | "admin" | "seller"; title: string; userName: string };
const ownerLinks = [
  { label: "Inicio", href: "/dashboard", icon: LayoutDashboard },
  { label: "Registrar venta", href: "/sales/new", icon: ShoppingCart },
  { label: "Ventas", href: "/sales", icon: ReceiptText },
  { label: "Productos", href: "/products", icon: Boxes },
  { label: "Reportes", href: "/reports", icon: ChartNoAxesCombined },
  { label: "Configuración", href: "/settings", icon: Settings },
];
const adminLinks = [
  { label: "Resumen", href: "/admin", icon: LayoutDashboard },
  { label: "Negocios", href: "/admin/businesses", icon: Store },
  { label: "Usuarios", href: "/admin/users", icon: Users },
  { label: "Actividad", href: "/admin/activity", icon: ReceiptText },
  { label: "Notificaciones", href: "/admin/notices", icon: MessageSquare },
  { label: "Configuración", href: "/admin/settings", icon: Settings },
];

function UserMenu({ planDaysRemaining = null, planTier = "unlimited", role, userName }: { planDaysRemaining?: number | null; planTier?: "free" | "basic" | "premium" | "unlimited"; role: "owner" | "admin" | "seller"; userName: string }) {
  const [open, setOpen] = useState(false);
  const { inbox } = useNotifications();
  const unread = role === "owner" ? inbox.unread_count : 0;
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, []);
  const roleLabel = role === "admin" ? "Administrador" : role === "seller" ? "Vendedor" : "Propietario";
  const planLabel = ({ free: "Free", basic: "Basic", premium: "Premium", unlimited: "Unlimited" } as const)[planTier];
  const planProgress = planTier === "unlimited" ? 10 : planDaysRemaining === null ? 0 : Math.min(10, Math.ceil(planDaysRemaining / 3));
  const planProgressColor = planDaysRemaining !== null && planDaysRemaining <= 5 ? "bg-red-500" : planDaysRemaining !== null && planDaysRemaining <= 10 ? "bg-amber-500" : "bg-brand";
  return (
    <div className="relative" ref={containerRef}>
      <button aria-expanded={open} aria-haspopup="menu" aria-label={`Perfil de ${userName}${unread ? `, ${unread} notificaciones pendientes` : ""}`} className="flex items-center gap-2 rounded-xl p-1.5 text-left transition hover:bg-accent" onClick={() => setOpen((current) => !current)} type="button">
        <div className="hidden text-right sm:block"><p className="max-w-40 truncate text-sm font-semibold">{userName}</p><p className="text-xs text-muted">{roleLabel}</p></div>
        <span className="relative"><UserCircle className="size-9 text-muted" />{unread > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[0.6rem] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}</span>
        <ChevronDown className={`size-4 text-muted transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+0.5rem)] z-30 w-72 rounded-2xl border bg-surface p-3 shadow-xl" role="menu">
          <div className="flex items-center gap-3 rounded-xl bg-background p-3">
            <UserCircle className="size-10 shrink-0 text-muted" />
            <div className="min-w-0"><p className="truncate text-sm font-bold">{userName}</p><p className="text-xs text-muted">{roleLabel}</p></div>
          </div>
          <div className="px-3 py-4 text-sm">
            <div className="flex items-center justify-between"><span className="text-muted">Plan</span><span className="rounded-full border bg-accent/60 px-3 py-1 text-xs font-semibold text-brand-strong">{planLabel}</span></div>
            {role === "owner" && <div className="mt-4">
              <div className="mb-2 flex items-center justify-between gap-3 text-xs"><span className="text-muted">Vigencia</span><strong className={planDaysRemaining !== null && planDaysRemaining <= 5 ? "text-red-600 dark:text-red-400" : "text-foreground"}>{planTier === "unlimited" ? "Sin límite de días" : planDaysRemaining === null ? "No configurada" : planDaysRemaining === 0 ? "Plan vencido" : `${planDaysRemaining} ${planDaysRemaining === 1 ? "día restante" : "días restantes"}`}</strong></div>
              <div aria-label={planTier === "unlimited" ? "Plan sin vencimiento" : `${planDaysRemaining ?? 0} días restantes`} aria-valuemax={30} aria-valuemin={0} aria-valuenow={planTier === "unlimited" ? 30 : planDaysRemaining ?? 0} className="grid grid-cols-10 gap-1" role="progressbar">
                {Array.from({ length: 10 }, (_, index) => <span className={`h-2 rounded-full transition-colors ${index < planProgress ? planProgressColor : "bg-border"}`} key={index} />)}
              </div>
            </div>}
          </div>
          <Link className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-foreground transition hover:bg-accent" href={role === "admin" ? "/admin/settings" : "/settings"} onClick={() => setOpen(false)} role="menuitem">
            <Settings className="size-4 text-muted" /> {role === "seller" ? "Mi cuenta" : "Configuración"}
          </Link>
          {role !== "seller" && <Link className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-foreground transition hover:bg-accent" href={role === "admin" ? "/admin/notices" : "/notifications"} onClick={() => setOpen(false)} role="menuitem">
            <Bell aria-hidden="true" className="size-4 text-muted" /><span>Notificaciones</span>{unread > 0 && <span className="ml-auto rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">{unread > 99 ? "99+" : unread}</span>}
          </Link>}
          <form action={logout}><button className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-red-700 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30" role="menuitem" type="submit"><LogOut className="size-4" /> Cerrar sesión</button></form>
        </div>
      )}
    </div>
  );
}

export function AppShell({ accentTheme = "blue", children, enableCredits = false, enableCustomers = false, enableSuppliers = false, exchangeRate, notificationInbox = EMPTY_INBOX, notificationScope = "", planDaysRemaining, planTier, role, title, userName }: AppShellProps) {
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const links = role === "admin" ? adminLinks : role === "seller" ? [ownerLinks[1], { ...ownerLinks[2], label: "Mis ventas" }, { ...ownerLinks[5], label: "Mi cuenta" }] : [
    ...ownerLinks.slice(0, 4),
    ...(enableSuppliers ? [{ label: "Proveedores", href: "/suppliers", icon: Truck }] : []),
    ...(enableCustomers ? [{ label: "Clientes", href: "/customers", icon: UserRound }] : []),
    ...(enableCredits ? [{ label: "Por cobrar", href: "/receivables", icon: CircleDollarSign }] : []),
    ...ownerLinks.slice(4),
  ];
  const pathname = usePathname();
  const activeHref = links.filter(({ href }) => href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const mobilePrimaryLinks = role === "owner" ? links.slice(0, 4) : links.filter(link => link.href !== "/admin/notices");
  const mobileMoreLinks = role === "owner" ? links.slice(4) : [];
  const mobileMoreActive = mobileMoreLinks.some(({ href }) => href === activeHref);
  return (
    <NotificationProvider enabled={role === "owner"} initialInbox={notificationInbox} scope={notificationScope}>
    <div className={cn("h-dvh overflow-hidden bg-background text-foreground transition-[grid-template-columns] duration-300 lg:grid", sidebarCollapsed ? "lg:grid-cols-[4.75rem_1fr]" : "lg:grid-cols-[17rem_1fr]")} data-accent={accentTheme} data-app-shell>
      <aside className={cn("hidden h-dvh overflow-y-auto overscroll-contain border-r bg-surface py-6 transition-[padding] duration-300 lg:flex lg:flex-col", sidebarCollapsed ? "px-2" : "px-4")}>
        <BrandMark className={sidebarCollapsed ? "justify-center" : "px-2"} compact={sidebarCollapsed} />
        <nav aria-label="Navegación principal" className="mt-9 space-y-1">
          {links.map(({ label, href, icon: Icon }) => <Link aria-current={href === activeHref ? "page" : undefined} className={cn("flex min-h-11 items-center rounded-xl text-sm font-medium text-muted transition hover:bg-accent hover:text-brand-strong", sidebarCollapsed ? "justify-center px-2" : "gap-3 px-3", href === activeHref && "bg-accent text-brand-strong")} href={href} key={href} title={sidebarCollapsed ? label : undefined}><Icon aria-hidden="true" className="size-[1.125rem] shrink-0" />{!sidebarCollapsed && label}</Link>)}
        </nav>
        <button aria-label={sidebarCollapsed ? "Expandir menú lateral" : "Contraer menú lateral"} className={cn("mt-auto flex min-h-11 items-center rounded-xl text-sm font-semibold text-muted transition hover:bg-accent hover:text-brand-strong", sidebarCollapsed ? "justify-center px-2" : "gap-3 px-3")} onClick={() => setSidebarCollapsed((collapsed) => !collapsed)} title={sidebarCollapsed ? "Expandir menú" : undefined} type="button">{sidebarCollapsed ? <PanelLeftOpen className="size-5" /> : <><PanelLeftClose className="size-5" /><span>Contraer menú</span></>}</button>
      </aside>
      <div className="flex h-dvh min-w-0 flex-col overflow-hidden">
        <header className="z-10 flex h-16 shrink-0 items-center justify-between gap-2 border-b bg-surface/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3"><BrandMark compact className="shrink-0 lg:hidden" /><h1 className="truncate text-lg font-bold tracking-tight">{title}</h1></div>
          <div className={cn("flex shrink-0 items-center", exchangeRate ? "gap-1 sm:gap-2" : "gap-2")}><InstallButton compactOnMobile={Boolean(exchangeRate)} />{exchangeRate}<ThemeToggle /><UserMenu planDaysRemaining={planDaysRemaining} planTier={planTier} role={role} userName={userName} /></div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8">{role === "owner" && <NotificationAlerts />}{children}</main>
      </div>
      {mobileMoreOpen && role === "owner" && <div className="fixed inset-0 z-50 bg-black/45 lg:hidden" onClick={() => setMobileMoreOpen(false)} role="presentation" />}
      {mobileMoreOpen && role === "owner" && <section aria-label="Más opciones" className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[70] rounded-3xl border bg-surface p-3 shadow-2xl lg:hidden">
        <div className="flex items-center justify-between px-2 pb-2"><h2 className="font-bold">Más opciones</h2><button aria-label="Cerrar más opciones" className="grid size-9 place-items-center rounded-xl text-muted hover:bg-accent" onClick={() => setMobileMoreOpen(false)} type="button"><X className="size-5" /></button></div>
        <div className="grid grid-cols-2 gap-2">{mobileMoreLinks.map(({ label, href, icon: Icon }) => <Link aria-current={href === activeHref ? "page" : undefined} className={cn("flex min-h-14 items-center gap-3 rounded-2xl px-4 text-sm font-semibold text-muted transition hover:bg-accent hover:text-brand-strong", href === activeHref && "bg-accent text-brand-strong")} href={href} key={href} onClick={() => setMobileMoreOpen(false)}><Icon className="size-5" />{label}</Link>)}</div>
      </section>}
      <nav aria-label="Navegación móvil" className={cn("fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden", mobileMoreOpen && "z-[60]", role === "seller" && "grid-cols-3")}>
        {mobilePrimaryLinks.map(({ label, href, icon: Icon }) => <Link aria-current={href === activeHref ? "page" : undefined} className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-[0.65rem] font-medium text-muted hover:text-brand", href === activeHref && "bg-accent text-brand-strong")} href={href} key={href} onClick={() => setMobileMoreOpen(false)}><Icon aria-hidden="true" className="size-5" />{label === "Registrar venta" ? <><span className="max-w-16 truncate sm:hidden">Registrar</span><span className="hidden max-w-20 truncate sm:inline">Registrar venta</span></> : <span className="max-w-16 truncate">{label}</span>}</Link>)}
        {role === "owner" && <Link aria-expanded={mobileMoreOpen} className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-[0.65rem] font-medium text-muted hover:text-brand", (mobileMoreActive || mobileMoreOpen) && "bg-accent text-brand-strong")} href={pathname} onClick={(event) => { event.preventDefault(); setMobileMoreOpen((open) => !open); }}><Grid2X2 aria-hidden="true" className="size-5" /><span className="max-w-16 truncate">Más</span></Link>}
      </nav>
    </div>
    </NotificationProvider>
  );
}
