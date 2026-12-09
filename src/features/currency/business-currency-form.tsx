"use client";

import { useActionState, useId, useState } from "react";
import { updateBusinessCurrency, type CurrencyActionState } from "@/features/currency/actions";
import { formatCurrencyAmount } from "@/features/currency/conversion";
import type { BusinessCurrency } from "@/features/currency/types";
import { cn } from "@/lib/utils";

const initialState: CurrencyActionState = {};

export function BusinessCurrencyForm({ currency }: { currency: BusinessCurrency }) {
  const [state, action, pending] = useActionState(updateBusinessCurrency, initialState);
  const [mode, setMode] = useState(currency.rate_mode);
  const [enabled, setEnabled] = useState(currency.is_enabled);
  const detailsId = useId();
  const currencyName = currency.currency_code === "VES" ? "Bolívares" : "Pesos colombianos";

  return (
    <form action={action} className={cn(
      "rounded-2xl border bg-background p-4 transition-[border-color,box-shadow] duration-300 motion-reduce:transition-none",
      enabled && "border-brand/25 shadow-sm",
    )}>
      <input name="currency_code" type="hidden" value={currency.currency_code} />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h4 className="font-bold">{currencyName}</h4>
          <p className="mt-1 text-xs text-muted">
            {enabled
              ? currency.automatic_rate
                ? `Automática: 1 USD = ${formatCurrencyAmount(currency.automatic_rate, currency.currency_code)}`
                : "Tasa automática aún no disponible"
              : "Moneda desactivada"}
          </p>
        </div>
        <label className="relative inline-flex min-h-6 cursor-pointer items-center">
          <input
            aria-controls={detailsId}
            aria-expanded={enabled}
            aria-label={`Activar ${currencyName}`}
            checked={enabled}
            className="peer sr-only"
            name="is_enabled"
            onChange={(event) => setEnabled(event.target.checked)}
            type="checkbox"
          />
          <span aria-hidden="true" className="h-6 w-11 rounded-full bg-border transition-colors duration-300 peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-brand after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:duration-300 after:ease-[cubic-bezier(0.22,1,0.36,1)] peer-checked:after:translate-x-5 motion-reduce:transition-none motion-reduce:after:transition-none" />
        </label>
      </div>

      <div
        aria-hidden={!enabled}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          enabled ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
        id={detailsId}
        inert={!enabled}
      >
        <div className="min-h-0 overflow-hidden">
          <div className={cn(
            "pt-4 transition-transform duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            enabled ? "translate-y-0" : "-translate-y-2",
          )}>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1 text-xs font-semibold">Actualización<select className="h-10 rounded-xl border px-3" name="rate_mode" onChange={(event) => setMode(event.target.value as "automatic" | "manual")} value={mode}><option value="automatic">Automática</option><option value="manual">Manual</option></select></label>
              <label className="grid gap-1 text-xs font-semibold">Tasa manual<input className="h-10 rounded-xl border px-3 disabled:opacity-50" defaultValue={currency.manual_rate ?? ""} disabled={mode !== "manual"} min="0.00000001" name="manual_rate" step="0.00000001" type="number" /></label>
              <label className="grid gap-1 text-xs font-semibold">Ajuste automático (%)<input className="h-10 rounded-xl border px-3 disabled:opacity-50" defaultValue={currency.adjustment_percent} disabled={mode !== "automatic"} max="100" min="-50" name="adjustment_percent" step="0.01" type="number" /></label>
              <label className="grid gap-1 text-xs font-semibold">{currency.currency_code === "VES" ? "Redondear hacia arriba a" : "Redondear a"}<select className="h-10 rounded-xl border px-3" defaultValue={currency.rounding_increment} name="rounding_increment"><option value="0.01">0,01</option><option value="1">1</option><option value="10">10</option><option value="100">100</option><option value="1000">1.000</option></select></label>
            </div>
            {currency.currency_code === "VES" && <p className="mt-3 text-xs text-muted">Cada unidad o porción por peso o volumen se redondea hacia arriba. El total suma las líneas y resta el descuento convertido.</p>}
            {currency.effective_rate && <p className="mt-3 rounded-xl bg-accent p-3 text-sm font-semibold text-brand">Tasa efectiva: 1 USD = {formatCurrencyAmount(currency.effective_rate, currency.currency_code)}</p>}
          </div>
        </div>
      </div>

      {state.error && <p aria-live="polite" className="mt-3 text-sm text-red-600">{state.error}</p>}
      {state.success && <p aria-live="polite" className="mt-3 text-sm text-brand">{state.success}</p>}
      <button className="mt-4 min-h-10 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={pending} type="submit">{pending ? "Guardando..." : "Guardar moneda"}</button>
    </form>
  );
}
