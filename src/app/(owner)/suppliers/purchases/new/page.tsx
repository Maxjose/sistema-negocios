import { randomUUID } from "node:crypto";
import Link from "next/link";
import { getSupplierOptions, getSupplierProducts, getSuppliersContext } from "@/features/suppliers/data";
import { PurchaseForm } from "@/features/suppliers/purchase-form";
import { linkButtonClass, panelClass, SupplierEmpty } from "@/features/suppliers/ui";

export default async function NewPurchasePage({ searchParams }: { searchParams: Promise<{ supplier?: string }> }) {
  const [{ today, currency, useStock }, options, products, filters] = await Promise.all([
    getSuppliersContext(), getSupplierOptions(), getSupplierProducts(), searchParams,
  ]);
  const suppliers = options.filter((entry) => entry.is_active);
  const selected = suppliers.find((entry) => entry.id === filters.supplier)?.id ?? "";
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link className={linkButtonClass} href="/suppliers/purchases">Volver a compras</Link>
      <h2 className="text-2xl font-bold">Registrar compra</h2>
      {!suppliers.length ? (
        <SupplierEmpty>Necesitas al menos un proveedor activo. <Link className="font-semibold text-brand-strong" href="/suppliers">Abrir directorio</Link></SupplierEmpty>
      ) : !products.length ? (
        <SupplierEmpty>Necesitas al menos un producto activo. <Link className="font-semibold text-brand-strong" href="/products">Abrir catálogo</Link></SupplierEmpty>
      ) : (
        <section className={panelClass}>
          <PurchaseForm currency={currency} products={products} requestId={randomUUID()} selected={selected} suppliers={suppliers} today={today} useStock={useStock} />
        </section>
      )}
    </div>
  );
}
