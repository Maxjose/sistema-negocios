"use client";

import { useActionState, useRef } from "react";
import { deleteProduct, type CatalogState } from "@/features/catalog/actions";

const initialState: CatalogState = {};

export function ProductDeleteCard({ eligible, productId, productName }: {
  eligible: boolean | null;
  productId: string;
  productName: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(() => deleteProduct(productId), initialState);

  return (
    <aside className="rounded-2xl border bg-surface p-5">
      <h3 className="font-bold">Eliminar producto</h3>
      {eligible !== true && (
        <p className="mt-2 text-xs text-muted">
          {eligible === false
            ? "Este producto tiene ventas, compras o ajustes de inventario. Puedes cambiar su estado a Inactivo."
            : "No se pudo comprobar el historial. Recarga la página para volver a intentarlo."}
        </p>
      )}
      <button
        className="mt-4 min-h-11 w-full rounded-xl border border-red-300 px-3 text-sm font-semibold text-red-700 disabled:opacity-50 dark:text-red-300"
        disabled={eligible !== true}
        onClick={() => dialogRef.current?.showModal()}
        type="button"
      >
        Eliminar producto
      </button>
      <dialog
        aria-describedby="delete-product-description"
        aria-labelledby="delete-product-title"
        className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-3xl border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/55"
        onCancel={(event) => { if (pending) event.preventDefault(); }}
        ref={dialogRef}
      >
        <form action={action}>
          <h4 className="text-lg font-bold" id="delete-product-title">¿Eliminar “{productName}”?</h4>
          <p className="mt-2 text-sm text-muted" id="delete-product-description">El producto se eliminará del catálogo de forma permanente.</p>
          {state.error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{state.error}</p>}
          <div className="mt-6 grid grid-cols-2 gap-3">
            <button autoFocus className="min-h-11 rounded-xl border bg-surface text-sm font-semibold" disabled={pending} onClick={() => dialogRef.current?.close()} type="button">Cancelar</button>
            <button className="min-h-11 rounded-xl bg-red-700 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60" disabled={pending} type="submit">{pending ? "Eliminando…" : "Sí, eliminar"}</button>
          </div>
        </form>
      </dialog>
    </aside>
  );
}
