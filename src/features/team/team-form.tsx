"use client";
import { useActionState, useId } from "react";
import { createTeamMember, updateTeamMember, type TeamState } from "./actions";
import type { TeamMember } from "./types";

export function TeamForm({ member, saveAction }: {
  member?: TeamMember;
  saveAction?: (state: TeamState, form: FormData) => Promise<TeamState>;
}) {
  const id = useId();
  const [state, action, pending] = useActionState<TeamState, FormData>(
    saveAction ?? (member ? updateTeamMember.bind(null, member.id) : createTeamMember),
    {},
  );
  return <form action={action} className="mt-4 grid gap-4">
    <label className="grid gap-2 text-sm font-semibold" htmlFor={`${id}-name`}>Nombre<input className="h-11 min-w-0 rounded-xl border bg-surface px-3" defaultValue={member?.full_name} id={`${id}-name`} maxLength={100} minLength={2} name="full_name" required /></label>
    {!member && <>
      <label className="grid gap-2 text-sm font-semibold" htmlFor={`${id}-email`}>Correo<input autoComplete="off" className="h-11 min-w-0 rounded-xl border bg-surface px-3" id={`${id}-email`} name="email" required type="email" /></label>
      <label className="grid gap-2 text-sm font-semibold" htmlFor={`${id}-password`}>Contraseña temporal<input autoComplete="new-password" className="h-11 min-w-0 rounded-xl border bg-surface px-3" id={`${id}-password`} maxLength={128} minLength={12} name="password" required type="password" /></label>
      <p className="text-xs leading-5 text-muted">Mínimo 12 caracteres. El vendedor deberá cambiarla en su primer ingreso. Comparte estos datos directamente con él.</p>
    </>}
    <fieldset className="grid gap-3 rounded-xl border p-4"><legend className="px-1 text-sm font-semibold">Permisos opcionales</legend>
      <label className="flex min-h-8 items-center gap-3 text-sm"><input defaultChecked={member?.can_discount ?? false} name="can_discount" type="checkbox" /> Aplicar descuentos</label>
      <label className="flex min-h-8 items-center gap-3 text-sm"><input defaultChecked={member?.can_credit ?? false} name="can_credit" type="checkbox" /> Registrar ventas a crédito</label>
      <p className="text-xs text-muted">Se aplican cuando estas funciones también están habilitadas en el negocio.</p>
    </fieldset>
    {member && <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input defaultChecked={member.status === "active"} name="active" type="checkbox" /> Cuenta activa</label>}
    {member && <p className="text-xs leading-5 text-muted">Al desactivarla, se bloquea el acceso y se conservan sus ventas.</p>}
    {state.error && <p className="text-sm text-red-600" role="alert">{state.error}</p>}
    {state.success && <p className="text-sm text-brand" role="status">{state.success}</p>}
    <button className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50 sm:justify-self-start" disabled={pending} type="submit">{pending ? "Guardando…" : member ? "Guardar vendedor" : "Crear vendedor"}</button>
  </form>;
}
