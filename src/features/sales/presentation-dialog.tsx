"use client";

import { useEffect, useId, useRef, useState } from "react";
import { lineAmount } from "@/features/catalog/measurement";
import type { PosProduct, ProductPresentation } from "@/features/catalog/types";
import type { CurrencyDisplayConfig } from "@/features/currency/types";
import { CurrencyEquivalents } from "@/features/currency/currency-equivalents";
import { activeConversionRates, convertLineAmount } from "@/features/currency/conversion";
import { formatMoney, formatUnitPrice } from "@/lib/money";
import { presentationLabel } from "./pos-presentations";

export function PresentationDialog({ product, availableUnits, config, onClose, onConfirm }: {
  product: PosProduct;
  availableUnits: number | null;
  config: CurrencyDisplayConfig;
  onClose: () => void;
  onConfirm: (quantity: number, presentation?: ProductPresentation) => boolean;
}) {
  const [selection, setSelection] = useState("");
  const [value, setValue] = useState("1");
  const [rejected, setRejected] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);

  const presentations = product.product_presentations ?? [];
  const presentation = presentations.find((option) => option.id === selection);
  const unitPrice = presentation?.sale_price ?? product.sale_price;
  const quantity = Number(value);
  const factor = presentation?.units_per_presentation ?? 1;
  const maximum = Math.floor(Math.min(2_147_483_647, availableUnits ?? 2_147_483_647) / factor);
  const subtotal = Number.isSafeInteger(quantity) && quantity > 0 && quantity <= maximum
    ? lineAmount(unitPrice, quantity, "unit") : null;
  const equivalents = subtotal === null ? [] : activeConversionRates(config).map((rate) => ({
    currency: rate.currency,
    amount: convertLineAmount({ unitPrice, quantity, saleUnit: "unit", subtotal }, rate),
  }));
  const confirm = () => {
    if (subtotal !== null && !onConfirm(quantity, presentation)) setRejected(true);
  };

  return (
    <dialog aria-labelledby={title} className="m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-3xl border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/55" onCancel={onClose} ref={dialog}>
      <h3 className="text-lg font-bold" id={title}>{product.name}</h3>
      <div className="mt-5 grid gap-3">
        <label className="grid gap-1.5 text-sm font-semibold">Presentación
          <select autoFocus className="h-11 rounded-xl border bg-surface px-3" onChange={(event) => { setSelection(event.target.value); setRejected(false); }} value={selection}>
            <option value="">Unidad · {formatUnitPrice(product.sale_price, config.baseCurrency)}</option>
            {presentations.map((option) => <option key={option.id} value={option.id}>{presentationLabel(option)} · {formatUnitPrice(option.sale_price, config.baseCurrency)}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Cantidad
          <input className="h-11 rounded-xl border bg-surface px-3" inputMode="numeric" min={1} max={maximum}
            onChange={(event) => { setValue(event.target.value); setRejected(false); }}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); confirm(); } }}
            step={1} type="number" value={value} />
        </label>
      </div>
      {availableUnits !== null && <p className="mt-2 text-xs text-muted">Disponibles para agregar en esta presentación: {maximum}</p>}
      {rejected && <p className="mt-2 text-sm text-red-700 dark:text-red-300" role="alert">No se pudo agregar la cantidad. Revisa el carrito y la existencia.</p>}
      {subtotal !== null && <div aria-live="polite" className="mt-4 rounded-xl bg-background p-3 font-semibold">
        {formatMoney(subtotal, config.baseCurrency)}
        <CurrencyEquivalents values={equivalents} />
      </div>}
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button className="min-h-11 rounded-xl border text-sm font-semibold" onClick={onClose} type="button">Cancelar</button>
        <button className="min-h-11 rounded-xl bg-brand text-sm font-semibold text-white disabled:opacity-50" disabled={subtotal === null} onClick={confirm} type="button">Agregar</button>
      </div>
    </dialog>
  );
}
