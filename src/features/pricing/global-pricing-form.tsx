"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatMoney, formatUnitPrice } from "@/lib/money";
import { markupPrice, MAX_MARKUP_PERCENT } from "./calculation";
import { updateGlobalMarkup, type PricingState } from "./actions";
import type { PricingConfig } from "./types";

export function GlobalPricingForm({ config }: { config: PricingConfig }) {
  const [percent, setPercent] = useState(String(config.globalMarkupPercent ?? ""));
  const [state, action, pending] = useActionState<PricingState, FormData>(updateGlobalMarkup, {});
  const example = percent.trim() ? markupPrice(10, Number(percent)) : null;
  return (
    <form action={action} className="mt-5 space-y-5">
      <label className="block max-w-xs"><span className="text-sm font-semibold">Incremento global sobre el costo (%)</span><input className="mt-2 h-11 w-full rounded-xl border bg-background px-3" max={MAX_MARKUP_PERCENT} min="0" name="global_markup_percent" onChange={(event) => setPercent(event.target.value)} placeholder="Ej. 30" required step="0.01" type="number" value={percent} /></label>
      <div aria-live="polite" className="rounded-xl bg-accent p-4 text-sm">
        <p className="font-semibold text-brand-strong">{example === null ? "Define el porcentaje de tu tienda" : `Costo ${formatMoney(10, config.currencyCode)} + ${percent} % = ${formatUnitPrice(example, config.currencyCode)}`}</p>
        <p className="mt-2 text-muted">{config.linkedProducts} producto(s) utilizan el porcentaje global. Al guardar, se actualizarán todos, incluidos los inactivos.</p>
      </div>
      <p className="text-sm text-muted">Al crear o editar un producto, elige precio fijo, porcentaje individual o porcentaje global. Las ventas anteriores conservan sus precios.</p>
      {state.error && <p aria-live="polite" className="text-sm text-red-600">{state.error}</p>}
      {state.success && <p aria-live="polite" className="text-sm text-brand">{state.success}</p>}
      <Button disabled={pending} type="submit">{pending ? "Actualizando precios..." : "Guardar porcentaje"}</Button>
    </form>
  );
}
