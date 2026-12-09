"use client";

import { useActionState } from "react";
import type { CatalogState } from "./actions";
import { removeProductPresentation, restockProductPresentation, saveProductPresentation } from "./presentation-actions";
import type { ProductPresentation } from "./types";

const field = "mt-1 min-h-10 w-full rounded-xl border bg-surface px-3 font-normal";
const button = "min-h-10 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50";

function FormStatus({ state }: { state: CatalogState }) {
  if (state.error) return <p className="text-sm text-red-700 dark:text-red-300" role="alert">{state.error}</p>;
  if (state.success) return <p className="text-sm text-brand" role="status">{state.success}</p>;
  return null;
}

function PresentationForm({ productId, presentation }: { productId: string; presentation?: ProductPresentation }) {
  const [state, save, pending] = useActionState(saveProductPresentation.bind(null, productId, presentation?.id ?? null), {});
  const [deleteState, remove, removing] = useActionState(
    () => presentation ? removeProductPresentation(productId, presentation.id) : {},
    {},
  );

  return (
    <div className="rounded-xl border bg-background p-4">
      <form action={save} className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">Nombre<input className={field} defaultValue={presentation?.name} maxLength={80} name="name" placeholder="Caja" required /></label>
        <label className="text-sm font-semibold">Unidades por empaque<input className={field} defaultValue={presentation?.units_per_presentation} max={2_147_483_647} min={2} name="units_per_presentation" required step={1} type="number" /></label>
        <label className="text-sm font-semibold">Precio por empaque<input className={field} defaultValue={presentation?.sale_price} max="999999999999.9999" min={0} name="sale_price" required step="0.0001" type="number" /></label>
        <label className="text-sm font-semibold">Código de barras (opcional)<input className={field} defaultValue={presentation?.barcode ?? ""} maxLength={80} name="barcode" /></label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button className={button} disabled={pending || removing} type="submit">{presentation ? "Guardar cambios" : "Agregar presentación"}</button>
          <FormStatus state={state} />
        </div>
      </form>
      {presentation && <form action={remove} className="mt-3 flex flex-wrap items-center gap-3"
        onSubmit={(event) => {
          if (!window.confirm(`¿Quitar “${presentation.name}” del catálogo de venta?`)) event.preventDefault();
        }}>
        <button className="min-h-10 text-sm font-semibold text-red-700 disabled:opacity-50 dark:text-red-300" disabled={pending || removing} type="submit">Quitar presentación</button>
        <FormStatus state={deleteState} />
      </form>}
    </div>
  );
}

export function ProductPresentations({ productId, presentations }: {
  productId: string; presentations: ProductPresentation[];
}) {
  return (
    <section className="mt-6 space-y-4 rounded-2xl border bg-surface p-5 sm:p-7">
      <div>
        <h3 className="font-bold">Presentaciones de venta</h3>
        <p className="mt-1 text-sm text-muted">Cada empaque tiene su propio precio y descuenta unidades del mismo inventario.</p>
      </div>
      {presentations.map((presentation) => <PresentationForm key={presentation.id} productId={productId} presentation={presentation} />)}
      <PresentationForm productId={productId} />
    </section>
  );
}

export function RestockPresentationForm({ productId, presentations }: {
  productId: string; presentations: ProductPresentation[];
}) {
  const [state, action, pending] = useActionState(restockProductPresentation.bind(null, productId), {});
  return (
    <form action={action} className="grid gap-3">
      <label className="text-sm font-semibold">Presentación<select className={field} name="stock_option" required>
        <option value="unit">Unidad</option>
        {presentations.map((presentation) => <option key={presentation.id} value={`${presentation.id}:${presentation.units_per_presentation}`}>{presentation.name} × {presentation.units_per_presentation}</option>)}
      </select></label>
      <label className="text-sm font-semibold">Cantidad a agregar<input className={field} min={1} max={2_147_483_647} name="count" required step={1} type="number" /></label>
      <label className="text-sm font-semibold">Motivo<input className={field} maxLength={250} name="reason" required /></label>
      <FormStatus state={state} />
      <button className={button} disabled={pending} type="submit">Agregar al inventario</button>
    </form>
  );
}
