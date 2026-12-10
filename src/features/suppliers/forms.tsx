"use client";

import { startTransition, useActionState } from "react";
import { Button } from "@/components/ui/button";
import { phoneCountries, splitPhone } from "@/features/customers/phone";
import type { PaymentMethod } from "@/features/catalog/types";
import { changeSupplierState, registerPayablePayment, saveSupplier } from "./actions";
import type { Supplier, SupplierActionState } from "./types";
import { inputClass } from "./ui";

export function SupplierFeedback({ state }: { state: SupplierActionState }) {
  if (state.error) return <p className="rounded-xl bg-red-100 p-3 text-sm text-red-800" role="alert">{state.error}</p>;
  if (state.success) return <p className="rounded-xl bg-accent p-3 text-sm text-brand-strong" role="status">{state.success}</p>;
  return null;
}

export function SupplierForm({ supplier }: { supplier?: Supplier }) {
  const [state, action, pending] = useActionState(saveSupplier.bind(null, supplier?.id ?? null), {});
  const { countryCode, number } = splitPhone(supplier?.phone);
  const fields = [
    { name: "name", label: "Nombre o razón social", max: 160 },
    { name: "contact_name", label: "Persona de contacto", max: 160 },
    { name: "tax_id", label: "RIF o documento fiscal", max: 80 },
    { name: "email", label: "Correo electrónico", max: 254 },
    { name: "address", label: "Dirección", max: 500 },
  ] as const;
  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      startTransition(() => action(data));
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(({ name, label, max }) => (
          <label className={`text-sm font-semibold ${name === "name" || name === "address" ? "sm:col-span-2" : ""}`} key={name}>
            {label}
            <input className={inputClass} name={name} maxLength={max} minLength={name === "name" ? 2 : undefined}
              required={name === "name"} type={name === "email" ? "email" : "text"} defaultValue={supplier?.[name] ?? ""} />
          </label>
        ))}
        <fieldset className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 sm:col-span-2">
          <legend className="text-sm font-semibold">Teléfono</legend>
          <select aria-label="Código de país" className={inputClass} defaultValue={countryCode} name="country">
            {phoneCountries.map(({ code, flag, name }) => <option key={name} value={code}>{flag} {name} ({code})</option>)}
          </select>
          <input aria-label="Número de teléfono" autoComplete="tel-national" className={inputClass} defaultValue={number} maxLength={25} name="localPhone" type="tel" />
        </fieldset>
        <label className="text-sm font-semibold sm:col-span-2">Notas o condiciones
          <textarea className={`${inputClass} py-2`} defaultValue={supplier?.notes ?? ""} maxLength={1000} name="notes" rows={3} />
        </label>
      </div>
      <SupplierFeedback state={state} />
      <Button disabled={pending} type="submit">{pending ? "Guardando…" : supplier ? "Guardar cambios" : "Crear proveedor"}</Button>
    </form>
  );
}

export function SupplierStatusForm({ supplier, canDelete }: { supplier: Supplier; canDelete: boolean }) {
  const [state, action, pending] = useActionState(changeSupplierState.bind(null, supplier.id), {});
  return (
    <div className="space-y-3">
      <form action={action}>
        <Button disabled={pending} name="operation" type="submit" value={supplier.is_active ? "deactivate" : "activate"} variant="secondary">
          {supplier.is_active ? "Desactivar proveedor" : "Reactivar proveedor"}
        </Button>
      </form>
      {canDelete && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-red-700 dark:text-red-300">Eliminar proveedor</summary>
          <form action={action} className="mt-3 space-y-3">
            <label className="flex items-start gap-2"><input name="confirm" required type="checkbox" /> Confirmo que quiero eliminar esta ficha de forma permanente.</label>
            <Button disabled={pending} name="operation" type="submit" value="delete" variant="secondary">Confirmar eliminación</Button>
          </form>
        </details>
      )}
      <SupplierFeedback state={state} />
    </div>
  );
}

export function PayablePaymentForm({ id, requestId, methods, balance, currency }: {
  id: string; requestId: string; methods: PaymentMethod[]; balance: string; currency: string;
}) {
  const [state, action, pending] = useActionState(registerPayablePayment.bind(null, id), {});
  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      startTransition(() => action(data));
    }}>
      <input name="id" type="hidden" value={requestId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">Importe ({currency})
          <input className={inputClass} max={balance} min="0.01" name="amount" required step="0.01" type="number" />
        </label>
        <label className="text-sm font-semibold">Método de pago
          <select className={inputClass} name="method" required defaultValue="">
            <option value="" disabled>Selecciona un método</option>
            {methods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm font-semibold">Referencia o nota (opcional)
        <input className={inputClass} maxLength={1000} name="notes" />
      </label>
      <SupplierFeedback state={state} />
      <Button disabled={pending} type="submit">{pending ? "Registrando…" : "Registrar abono"}</Button>
    </form>
  );
}
