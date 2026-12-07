import "server-only";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { TeamMember } from "./types";

const memberFields = "id, full_name, role, status, can_discount, can_credit, must_change_password, last_login_at";

export async function getTeamMembers(): Promise<TeamMember[]> {
  const profile = await requireRole("owner");
  const { data, error } = await (await createClient()).from("profiles")
    .select(memberFields)
    .eq("business_id", profile.business_id).in("role", ["owner", "seller"]).order("created_at");
  if (error) throw new Error(error.message);
  return data as TeamMember[];
}

export async function getAdminBusinessTeam(businessId: string): Promise<TeamMember[]> {
  await requireRole("super_admin");
  const { data, error } = await (await createClient()).from("profiles")
    .select(memberFields)
    .eq("business_id", businessId)
    .in("role", ["owner", "seller"])
    .order("full_name");
  if (error) throw new Error(error.message);
  return data as TeamMember[];
}
