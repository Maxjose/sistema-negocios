"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { createCategory, createPaymentMethod, type CatalogState } from "@/features/catalog/actions";
import type { CashCurrencyOption } from "@/features/catalog/types";

const initialState: CatalogState = {};

export function CategoryCreateForm() {
  const [state, action, pending] = useActionState(createCategory, initialState);
  return <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto]"><input className="h-11 rounded-xl border bg-surface px-3" name="name" placeholder="Nueva categoría" required /><input name="display_order" type="hidden" value="999" /><Button disabled={pending} type="submit">{pending ? "Creando..." : "Agregar"}</Button>{state.error && <p className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}</form>;
}

export function PaymentCreateForm({ cashCurrencies = [] }: { cashCurrencies?: CashCurrencyOption[] }) {
  const [isCash, setIsCash] = useState(false);
  const [state, action, pending] = useActionState(async (previous: CatalogState, formData: FormData) => {
    const result = await createPaymentMethod(previous, formData);
    if (result.success) setIsCash(false);
    return result;
  }, initialState);

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto]">
      <input aria-label="Nombre del método" className="h-11 rounded-xl border bg-surface px-3" name="name" placeholder="Nuevo método" required />
      <input name="display_order" type="hidden" value="999" />
      <Button disabled={pending} type="submit">{pending ? "Creando..." : "Agregar"}</Button>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input checked={isCash} name="is_cash" onChange={(event) => setIsCash(event.target.checked)} type="checkbox" /> Es efectivo (permite calcular vuelto)
      </label>
      {isCash && cashCurrencies.length > 1 && (
        <label className="grid gap-1 text-sm sm:col-span-2">
          <span className="text-xs font-semibold text-muted">Moneda del efectivo</span>
          <select aria-label="Moneda del efectivo" className="h-10 rounded-xl border bg-surface px-3 text-sm" defaultValue="" name="cash_currency">
            {cashCurrencies.map((option) => (
              <option key={option.code} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      )}
      {state.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
    </form>
  );
}
