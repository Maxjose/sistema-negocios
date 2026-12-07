import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "owner" || profile.must_change_password || profile.maintenance_mode ||
    (profile.plan_expires_at && new Date(profile.plan_expires_at) <= new Date())) {
    return NextResponse.json({ error: "Acceso no disponible." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_business_notices", { p_limit: 0, p_offset: 0 });
  if (error) return NextResponse.json({ error: "No se pudieron consultar las notificaciones." }, { status: 503 });
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
