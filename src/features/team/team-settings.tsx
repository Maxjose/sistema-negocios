import { getTeamMembers } from "./data";
import { TeamForm } from "./team-form";

export async function TeamSettings() {
  const members = await getTeamMembers();
  const sellers = members.filter(member => member.role === "seller");
  return <div className="mt-6 max-w-3xl space-y-6">
    <section className="rounded-2xl border bg-surface p-4 sm:p-5">
      <h3 className="font-bold">Equipo del negocio</h3>
      <p className="mt-2 text-sm leading-6 text-muted">Cada vendedor usa su propia cuenta. Puede registrar ventas y consultar las que realizó, sin acceso a costos, ganancias ni configuración del negocio.</p>
      <p className="mt-3 text-xs text-muted">Propietarios: {members.filter(member => member.role === "owner").map(member => member.full_name).join(", ")}</p>
    </section>
    <section className="max-w-xl rounded-2xl border bg-surface p-4 sm:p-5"><h3 className="font-bold">Crear vendedor</h3><TeamForm /></section>
    <section aria-labelledby="team-sellers"><h3 className="font-bold" id="team-sellers">Vendedores · {sellers.length}</h3>
      {sellers.length === 0 && <p className="mt-3 text-sm text-muted">Todavía no has agregado vendedores.</p>}
      <div className="mt-4 grid gap-4">{sellers.map(member => <details className="rounded-2xl border bg-surface p-4 sm:p-5" key={member.id}>
        <summary className="cursor-pointer text-sm font-semibold">{member.full_name} <span className="ml-2 text-xs font-normal text-muted">{member.status === "active" ? "Activo" : "Inactivo"}{member.must_change_password ? " · Primer ingreso pendiente" : ""}</span></summary>
        <TeamForm member={member} />
      </details>)}</div>
    </section>
  </div>;
}
