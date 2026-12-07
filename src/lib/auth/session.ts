import { cache } from "react";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

export type UserRole = "super_admin" | "owner" | "seller";

export type CurrentProfile = {
  id: string;
  business_id: string | null;
  full_name: string;
  role: UserRole;
  status: "active" | "inactive";
  must_change_password: boolean;
  plan_tier: "free" | "basic" | "premium" | "unlimited" | null;
  plan_expires_at: string | null;
  business_name: string | null;
  maintenance_mode: boolean;
  can_discount: boolean;
  can_credit: boolean;
};

export const getCurrentProfile = cache(async (): Promise<CurrentProfile | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) {
    return null;
  }

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, business_id, full_name, role, status, must_change_password, can_discount, can_credit, businesses(name, status, plan_tier, plan_expires_at)",
    )
    .eq("id", userId)
    .single();

  let business = Array.isArray(data?.businesses)
    ? data.businesses[0]
    : data?.businesses;
  if (data?.role === "seller") {
    const { data: context, error: contextError } = await supabase.rpc("seller_business_context");
    if (contextError) return null;
    business = context;
  }
  const businessIsAllowed =
    data?.role === "super_admin" || business?.status === "active";

  if (error || !data || data.status !== "active" || !businessIsAllowed) {
    return null;
  }
  if (data.role !== "super_admin") {
    const { data: activeSession, error: sessionError } = await supabase.rpc("business_session_active");
    if (sessionError || !activeSession) return null;
  }
  const { data: maintenanceMode, error: maintenanceError } = await supabase.rpc("is_maintenance_mode");
  if (maintenanceError) return null;

  return {
    ...data,
    plan_tier: data.role !== "super_admin" ? business?.plan_tier ?? "free" : null,
    plan_expires_at: data.role !== "super_admin" ? business?.plan_expires_at ?? null : null,
    business_name: data.role !== "super_admin" ? business?.name ?? "Mi negocio" : null,
    maintenance_mode: Boolean(maintenanceMode),
  } as unknown as CurrentProfile;
});

export async function requireProfile() {
  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/login");
  }

  return profile;
}

export async function requireRole(role: UserRole) {
  const profile = await requireProfile();

  if (profile.role !== role) {
    redirect(profile.role === "super_admin" ? "/admin" : profile.role === "seller" ? "/sales/new" : "/dashboard");
  }
  if (role !== "super_admin" && profile.plan_expires_at && new Date(profile.plan_expires_at) <= new Date()) {
    redirect("/plan-expired");
  }
  if (role !== "super_admin" && profile.maintenance_mode) redirect("/maintenance");
  if (role !== "super_admin" && profile.must_change_password) redirect("/change-password");

  return profile;
}

export async function requireBusinessMember() {
  const profile = await requireProfile();
  if (profile.role === "super_admin") redirect("/admin");
  return requireRole(profile.role);
}
