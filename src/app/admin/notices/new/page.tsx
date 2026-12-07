import Link from "next/link";
import { getBusinesses } from "@/features/admin/data";
import { NoticeForm } from "@/features/notices/notice-form";

export default async function NewNoticePage() {
  const businesses = await getBusinesses();
  return <div className="max-w-2xl"><Link className="text-sm font-semibold text-brand-strong" href="/admin/notices">← Notificaciones</Link><h2 className="mt-4 text-2xl font-bold">Crear notificación</h2><NoticeForm businesses={businesses.map(({ id, name, status }) => ({ id, name, status }))} /></div>;
}
