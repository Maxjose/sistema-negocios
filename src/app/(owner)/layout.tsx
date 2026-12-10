import { AppShell } from "@/components/layout/app-shell";
import { requireBusinessMember } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { getBusinessAccent, getBusinessFeatures } from "@/features/catalog/data";
import { getNoticeSummary } from "@/features/notices/data";
import { getSellerBusinessContext } from "@/features/team/seller-data";

function remainingPlanDays(expiresAt: string) {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000));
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
    <AppShell accentTheme={accentTheme} enableCredits={features.enable_credits} enableCustomers={features.enable_customers} enableSuppliers={features.enable_suppliers} notificationInbox={notificationInbox} notificationScope={profile.business_id ?? profile.id} planDaysRemaining={planDaysRemaining} planTier={profile.plan_tier ?? "free"} role="owner" title={profile.business_name ?? "Mi negocio"} userName={profile.full_name}>
      {children}
    </AppShell>
  );
}
