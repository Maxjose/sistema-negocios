"use client";

import { useEffect, useRef, useState } from "react";
import type { PosProduct } from "@/features/catalog/types";
import { formatQuantity, fractionalMeasure, lineAmount, quantityFromInput, unitPriceSuffix } from "@/features/catalog/measurement";
import { formatMoney, formatUnitPrice } from "@/lib/money";
import { CurrencyEquivalents } from "@/features/currency/currency-equivalents";
import { activeConversionRates, convertLineAmount } from "@/features/currency/conversion";
import type { CurrencyDisplayConfig } from "@/features/currency/types";

export function MeasureDialog({ product, current, useStock, config, onClose, onConfirm }: {
  product: PosProduct; current: number; useStock: boolean; config: CurrencyDisplayConfig;
  onClose: () => void; onConfirm: (quantity: number) => void;
}) {
  const [value, setValue] = useState(current ? String(current) : "");
  const [usesLargeUnit, setUsesLargeUnit] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialogRef.current?.showModal(); }, []);
  const saleUnit = product.sale_unit;
  const measure = fractionalMeasure(saleUnit);
  if (!measure) return null;
  const unit = usesLargeUnit ? measure.large : measure.small;
  let quantity = 0;
  let error = "";
  try {
    quantity = quantityFromInput(Number(value), saleUnit, unit);
    if (quantity <= 0) error = `Introduce un ${measure.label.toLowerCase()} mayor que cero.`;
    else if (useStock && quantity > product.stock_quantity) error = `El ${measure.label.toLowerCase()} supera la existencia disponible.`;
  } catch (caught) { error = caught instanceof Error ? caught.message : "Cantidad inválida."; }
  const amount = lineAmount(product.sale_price, quantity, saleUnit);
  const equivalents = activeConversionRates(config).map((rate) => ({
    currency: rate.currency,
    amount: convertLineAmount({ unitPrice: product.sale_price, quantity, saleUnit, subtotal: amount }, rate),
  }));
  const confirm = () => { if (!error) onConfirm(quantity); };
  return <dialog aria-labelledby="measure-title" className="m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-3xl border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/55" onCancel={onClose} ref={dialogRef}>
    <h3 className="text-lg font-bold" id="measure-title">{product.name}</h3>
    <p className="mt-2 text-sm text-muted">{formatUnitPrice(product.sale_price, config.baseCurrency)}{unitPriceSuffix(saleUnit)}{useStock ? ` · ${formatQuantity(product.stock_quantity, saleUnit)} disponibles` : ""}</p>
    <div className="mt-5 grid grid-cols-[1fr_5rem] gap-2">
      <label className="grid gap-2 text-sm font-semibold">{measure.label}<input autoFocus className="h-12 min-w-0 rounded-xl border bg-surface px-3" inputMode="decimal" min={usesLargeUnit ? 0.001 : 1} onChange={(event) => setValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); confirm(); } }} step={usesLargeUnit ? "0.001" : "1"} type="number" value={value} /></label>
      <label className="grid gap-2 text-sm font-semibold">Medida<select className="h-12 rounded-xl border bg-surface px-2" onChange={(event) => { const nextUsesLargeUnit = event.target.value === measure.large; if (!error && value) setValue(String(nextUsesLargeUnit ? quantity / 1000 : quantity)); setUsesLargeUnit(nextUsesLargeUnit); }} value={unit}><option value={measure.small}>{measure.small}</option><option value={measure.large}>{measure.large}</option></select></label>
    </div>
    {value && error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
    <div aria-live="polite" className="mt-5 rounded-xl bg-background p-4"><p className="text-xs text-muted">Total de esta porción</p><p className="mt-1 text-xl font-bold">{formatMoney(amount, config.baseCurrency)}</p><CurrencyEquivalents values={equivalents} /></div>
    <div className="mt-6 grid grid-cols-2 gap-3"><button className="min-h-11 rounded-xl border text-sm font-semibold" onClick={onClose} type="button">Cancelar</button><button className="min-h-11 rounded-xl bg-brand text-sm font-semibold text-white disabled:opacity-50" disabled={Boolean(error)} onClick={confirm} type="button">{current ? `Guardar ${measure.label.toLowerCase()}` : "Agregar"}</button></div>
  </dialog>;
}
