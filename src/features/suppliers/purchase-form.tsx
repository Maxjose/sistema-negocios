"use client";

import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { fractionalMeasure, lineAmountCents, quantityFromInput } from "@/features/catalog/measurement";
import { registerPurchase } from "./actions";
import { SupplierFeedback } from "./forms";
import type { SupplierOption, SupplierProduct } from "./types";
import { inputClass, purchaseAmount } from "./ui";

type DraftItem = { key: number; productId: string; quantity: string; cost: string; updateCost: boolean };
const emptyLine = (key: number): DraftItem => ({ key, productId: "", quantity: "", cost: "", updateCost: false });

function amountFromCents(cents: bigint) {
  return `${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, "0")}`;
}

export function PurchaseForm({ suppliers, products, selected, today, currency, useStock, requestId }: {
  suppliers: SupplierOption[];
  products: SupplierProduct[];
  selected: string;
  today: string;
  currency: string;
  useStock: boolean;
  requestId: string;
}) {
  const [state, action, pending] = useActionState(registerPurchase, {});
  const [items, setItems] = useState([emptyLine(0)]);
  const [supplier, setSupplier] = useState(selected);
  const [credit, setCredit] = useState(false);
  const [purchaseDate, setPurchaseDate] = useState(today);
  const byId = new Map(products.map((product) => [product.id, product]));
  const allocated = new Set(items.map(({ productId }) => productId));
  const sorted = supplier
    ? [...products.filter((product) => product.supplier_id === supplier), ...products.filter((product) => product.supplier_id !== supplier)]
    : products;

  function update(key: number, update: Partial<DraftItem>) {
    setItems((current) => current.map((item) => item.key === key ? { ...item, ...update } : item));
  }

  function subtotal(item: DraftItem) {
    const product = byId.get(item.productId);
    if (!product || !item.quantity || !item.cost) return BigInt(0);
    try {
      return lineAmountCents(item.cost, quantityFromInput(Number(item.quantity), product.sale_unit), product.sale_unit);
    } catch {
      return BigInt(0);
    }
  }

  return (
    <form className="space-y-5" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      data.set("items", JSON.stringify(items.map((item) => ({
        product_id: item.productId, sale_unit: byId.get(item.productId)?.sale_unit,
        quantity: item.quantity, unit_cost: item.cost, update_cost: item.updateCost,
      }))));
      startTransition(() => action(data));
    }}>
      <input name="id" type="hidden" value={requestId} />
      <fieldset className="space-y-5 disabled:opacity-70" disabled={pending}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold">Proveedor
            <select className={inputClass} name="supplier" onChange={(event) => setSupplier(event.target.value)} required value={supplier}>
              <option disabled value="">Selecciona un proveedor</option>
              {suppliers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">Número de factura
            <input className={inputClass} maxLength={100} name="invoice" required />
          </label>
          <label className="text-sm font-semibold">Fecha de compra
            <input className={inputClass} max={today} name="purchasedOn" onChange={(event) => setPurchaseDate(event.target.value)} required type="date" value={purchaseDate} />
          </label>
          <label className="text-sm font-semibold">Condición de pago
            <select className={inputClass} name="paymentType" onChange={(event) => setCredit(event.target.value === "credit")} value={credit ? "credit" : "cash"}>
              <option value="cash">Contado</option><option value="credit">Crédito</option>
            </select>
          </label>
          {credit && <label className="text-sm font-semibold">Fecha de vencimiento
            <input className={inputClass} min={purchaseDate} name="dueDate" required type="date" />
          </label>}
        </div>
        <div className="space-y-3">
          <h3 className="font-bold">Productos de la factura</h3>
          {items.map((item, index) => {
            const product = byId.get(item.productId);
            const measure = fractionalMeasure(product?.sale_unit);
            return (
              <fieldset className="grid min-w-0 gap-3 rounded-xl border p-3 sm:grid-cols-2" key={item.key}>
                <legend className="px-1 text-xs font-semibold text-muted">Producto {index + 1}</legend>
                <label className="text-sm font-semibold sm:col-span-2">Producto
                  <select className={inputClass} required value={item.productId} onChange={(event) => {
                    const product = byId.get(event.target.value);
                    update(item.key, { productId: event.target.value, quantity: "", cost: product?.cost_price ?? "", updateCost: false });
                  }}>
                    <option disabled value="">Selecciona un producto</option>
                    {sorted.map((entry) => (
                      <option key={entry.id} value={entry.id} disabled={entry.id !== item.productId && allocated.has(entry.id)}>
                        {entry.name}{entry.sku ? ` · ${entry.sku}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-semibold">Cantidad ({measure?.large ?? "unidades"})
                  <input className={inputClass} min={measure ? "0.001" : "1"} onChange={(event) => update(item.key, { quantity: event.target.value })} required step={measure ? "0.001" : "1"} type="number" value={item.quantity} />
                </label>
                <label className="text-sm font-semibold">Costo por {measure?.priceName ?? "unidad"} ({currency})
                  <input className={inputClass} max="999999999999.9999" min="0" onChange={(event) => update(item.key, { cost: event.target.value })} required step="0.0001" type="number" value={item.cost} />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input checked={item.updateCost} onChange={(event) => update(item.key, { updateCost: event.target.checked })} type="checkbox" /> Actualizar costo en el catálogo
                </label>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="tabular-nums">Subtotal <strong>{purchaseAmount(amountFromCents(subtotal(item)), currency)}</strong></span>
                  {items.length > 1 && <button className="font-semibold text-brand-strong" type="button" onClick={() => setItems(items.filter((entry) => entry.key !== item.key))}>Quitar</button>}
                </div>
              </fieldset>
            );
          })}
          <Button disabled={items.length >= Math.min(100, products.length)} onClick={() => setItems([...items, emptyLine(Math.max(...items.map((item) => item.key)) + 1)])} variant="secondary">Agregar producto</Button>
        </div>
        <label className="block text-sm font-semibold">Notas (opcional)
          <textarea className={`${inputClass} py-2`} maxLength={1000} name="notes" rows={2} />
        </label>
        <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-4">
          <div>
            <p className="text-sm text-muted">Total de la factura</p>
            <p className="text-2xl font-bold tabular-nums">{purchaseAmount(amountFromCents(items.reduce((sum, item) => sum + subtotal(item), BigInt(0))), currency)}</p>
            {useStock && <p className="mt-1 text-sm text-muted">Al registrar, las cantidades se sumarán al inventario.</p>}
          </div>
          <Button type="submit">{pending ? "Registrando…" : "Registrar compra"}</Button>
        </div>
      </fieldset>
      <SupplierFeedback state={state} />
    </form>
  );
}
