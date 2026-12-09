"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { formatUnitPrice } from "@/lib/money";
import { formatProductCost, fractionalMeasure, type SaleUnit } from "@/features/catalog/measurement";
import type { Product } from "@/features/catalog/types";
import { markupPrice, MAX_MARKUP_PERCENT } from "./calculation";
import type { PricingConfig, PricingMode } from "./types";

export function ProductPricingFields({ product, config, saleUnit }: { product?: Product; config: PricingConfig; saleUnit: SaleUnit }) {
  const costDescriptionId = useId();
  const measure = fractionalMeasure(saleUnit);
  const priceSuffix = measure ? ` por ${measure.priceName}` : "";
  const [mode, setMode] = useState<PricingMode>(product?.pricing_mode ?? "fixed");
  const [cost, setCost] = useState(formatProductCost(product?.cost_price ?? 0));
  const [fixedPrice, setFixedPrice] = useState(formatProductCost(product?.sale_price ?? 0));
  const [percent, setPercent] = useState(String(product?.markup_percent ?? ""));
  const effectivePercent = mode === "global" ? config.globalMarkupPercent : percent.trim() ? Number(percent) : null;
  const calculated = cost.trim() && effectivePercent !== null ? markupPrice(cost, effectivePercent) : null;

  return (
    <>
      <div><label><span className="text-sm font-semibold">Precio de costo{priceSuffix}</span><input aria-describedby={costDescriptionId} className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" min="0" max="999999999999.9999" name="cost_price" onChange={(event) => setCost(event.target.value)} step="0.0001" type="number" required value={cost} /></label><p className="mt-1 text-xs text-muted" id={costDescriptionId}>Hasta 4 decimales, por ejemplo 0.237.</p></div>
      <label><span className="text-sm font-semibold">Cómo definir el precio</span><select className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" name="pricing_mode" onChange={(event) => setMode(event.target.value as PricingMode)} value={mode}><option value="fixed">Precio fijo</option><option value="individual">Porcentaje individual</option><option disabled={config.globalMarkupPercent === null} value="global">Porcentaje global{config.globalMarkupPercent === null ? " (sin configurar)" : ` (${config.globalMarkupPercent} %)`}</option></select></label>
      {mode === "fixed" ? (
        <label className="sm:col-span-2"><span className="text-sm font-semibold">Precio de venta{priceSuffix}</span><input className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" min="0" max="999999999999.9999" name="sale_price" onChange={(event) => setFixedPrice(event.target.value)} step="0.0001" type="number" required value={fixedPrice} /></label>
      ) : (
        <>
          {mode === "individual" && <label className="sm:col-span-2"><span className="text-sm font-semibold">Incremento individual sobre el costo (%)</span><input className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" min="0" max={MAX_MARKUP_PERCENT} name="markup_percent" onChange={(event) => setPercent(event.target.value)} placeholder="Ej. 30" required step="0.01" type="number" value={percent} /></label>}
          <div aria-live="polite" className="rounded-xl bg-accent p-4 sm:col-span-2">
            <p className="text-xs font-semibold text-muted">Precio de venta calculado{priceSuffix}</p>
            <p className="mt-1 text-xl font-bold text-brand-strong">{calculated === null ? "Introduce un costo y porcentaje válidos" : formatUnitPrice(calculated, config.currencyCode)}</p>
            <p className="mt-2 text-xs text-muted">{mode === "global" ? `Usa el ${config.globalMarkupPercent ?? 0} % de tu tienda y se actualizará cuando cambies el porcentaje global.` : "Se recalcula cuando cambias el costo o el porcentaje de este producto."}</p>
            {Number(cost) === 0 && <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">Con costo cero, el precio calculado será cero. Usa precio fijo si quieres otro importe.</p>}
          </div>
        </>
      )}
      {config.globalMarkupPercent === null && <p className="text-xs text-muted sm:col-span-2">Para usar el porcentaje global, configúralo en <Link className="font-semibold text-brand underline" href="/settings?tab=pricing">Configuración → Precios</Link>.</p>}
    </>
  );
}
