import { AppShell } from "@/components/layout/app-shell";
import { requireBusinessMember } from "@/lib/auth/session";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getBusinessAccent, getBusinessFeatures } from "@/features/catalog/data";
import { activeConversionRates } from "@/features/currency/conversion";
import { getCurrencyDisplayConfig } from "@/features/currency/data";
import { getNoticeSummary } from "@/features/notices/data";
import { getSellerBusinessContext } from "@/features/team/seller-data";

function remainingPlanDays(expiresAt: string) {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000));
}

async function ExchangeRateLink() {
  const config = await getCurrencyDisplayConfig().catch((error: unknown) => {
    console.error("No se pudo cargar la tasa del encabezado", error);
    return null;
  });
  if (!config?.enabled) return null;

  const rates = activeConversionRates(config);
  const rate = rates.find(({ currency }) => currency === "VES") ?? rates[0];
  const amount = rate && `${rate.currency === "VES" ? "Bs" : rate.currency} ${rate.rate.toLocaleString("es-VE", { maximumFractionDigits: 8 })}`;
  const label = amount ? `1 ${config.baseCurrency} = ${amount}` : "Configurar tasa";

  return (
    <Link
      aria-label={amount ? `Tasa de cambio: ${label}. Abrir configuración de monedas` : label}
      className="flex h-10 min-w-0 max-w-20 items-center gap-1 rounded-xl border bg-surface px-2 text-xs font-semibold tabular-nums text-brand-strong transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-brand sm:max-w-none sm:px-3"
      href="/settings?tab=currencies"
      title={label}
    >
      {amount && <span className="hidden whitespace-nowrap text-muted sm:inline">1 {config.baseCurrency} =</span>}
      <span className="truncate">{amount ?? "Sin tasa"}</span>
    </Link>
  );
}

export default async function OwnerLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const profile = await requireBusinessMember();
  if (profile.must_change_password) redirect("/change-password");
  if (profile.plan_expires_at && new Date(profile.plan_expires_at) <= new Date()) redirect("/plan-expired");
  if (profile.role === "seller") {
    const data = await getSellerBusinessContext();
    return <AppShell accentTheme={data.accent_theme} role="seller" title={profile.business_name ?? "Mi negocio"} userName={profile.full_name} planTier={profile.plan_tier ?? "free"}>{children}</AppShell>;
  }
  const [accentTheme, features, notificationInbox] = await Promise.all([getBusinessAccent(), getBusinessFeatures(), getNoticeSummary()]);
  const planDaysRemaining = profile.plan_tier === "unlimited" || !profile.plan_expires_at
    ? null
    : remainingPlanDays(profile.plan_expires_at);

  return (
    <AppShell accentTheme={accentTheme} enableCredits={features.enable_credits} enableCustomers={features.enable_customers} enableSuppliers={features.enable_suppliers} exchangeRate={features.enable_multicurrency ? <Suspense><ExchangeRateLink /></Suspense> : undefined} notificationInbox={notificationInbox} notificationScope={profile.business_id ?? profile.id} planDaysRemaining={planDaysRemaining} planTier={profile.plan_tier ?? "free"} role="owner" title={profile.business_name ?? "Mi negocio"} userName={profile.full_name}>
      {children}
    </AppShell>
  );
}
