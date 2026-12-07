import Link from "next/link";
import { updateBusinessSeller } from "@/features/team/actions";
import { getAdminBusinessTeam } from "@/features/team/data";
import { TeamForm } from "@/features/team/team-form";

export async function BusinessTeam({ businessId }: { businessId: string }) {
  const members = await getAdminBusinessTeam(businessId);

  return (
    <section className="mt-6 grid gap-4" aria-labelledby="business-team-title">
      <h3 className="font-bold" id="business-team-title">Equipo del negocio</h3>
      {members.length === 0 && <p className="text-sm text-muted">Este negocio todavía no tiene usuarios asignados.</p>}
      {members.map((member) => {
        const status = member.status === "active" ? "Activo" : "Inactivo";
        const label = (
          <>
            {member.full_name}
            <span className="block text-xs font-normal text-muted sm:ml-2 sm:inline">
              {member.role === "owner" ? "Propietario" : "Vendedor"} · {status}
              {member.must_change_password && " · Cambio de contraseña pendiente"}
            </span>
          </>
        );

        return member.role === "owner" ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface p-4 text-sm font-semibold" key={member.id}>
            <div className="min-w-0 break-words">{label}</div>
            <Link className="text-brand" href={`/admin/users/${member.id}`}>Editar propietario</Link>
          </div>
        ) : (
          <details className="rounded-2xl border bg-surface p-4" key={member.id}>
            <summary className="cursor-pointer break-words text-sm font-semibold">{label}</summary>
            <TeamForm member={member} saveAction={updateBusinessSeller.bind(null, businessId, member.id)} />
          </details>
        );
      })}
    </section>
  );
}
