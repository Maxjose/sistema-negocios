"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { createCategory, createPaymentMethod, type CatalogState } from "@/features/catalog/actions";

const initialState: CatalogState = {};

export function CategoryCreateForm() {
  const [state, action, pending] = useActionState(createCategory, initialState);
  return <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto]"><input className="h-11 rounded-xl border bg-surface px-3" name="name" placeholder="Nueva categoría" required /><input name="display_order" type="hidden" value="999" /><Button disabled={pending} type="submit">{pending ? "Creando..." : "Agregar"}</Button>{state.error && <p className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}</form>;
}

export function PaymentCreateForm() {
  const [state, action, pending] = useActionState(createPaymentMethod, initialState);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto]">
      <input aria-label="Nombre del método" className="h-11 rounded-xl border bg-surface px-3" name="name" placeholder="Nuevo método" required />
      <input name="display_order" type="hidden" value="999" />
      <Button disabled={pending} type="submit">{pending ? "Creando..." : "Agregar"}</Button>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input name="is_cash" type="checkbox" /> Es efectivo (permite calcular vuelto)
      </label>
      {state.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
    </form>
  );
}
