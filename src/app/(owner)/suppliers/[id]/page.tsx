import Link from "next/link";
import { getPurchases, getSupplier, getSupplierLinkedProductCount, getSupplierProducts, getSuppliersContext } from "@/features/suppliers/data";
import { SupplierForm, SupplierStatusForm } from "@/features/suppliers/forms";
import { linkButtonClass, panelClass, primaryLinkClass, PurchaseList } from "@/features/suppliers/ui";

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [supplier, { useStock }] = await Promise.all([getSupplier(id), getSuppliersContext()]);
  const [{ entries, count }, linkedProducts, products] = await Promise.all([
    getPurchases(id, 1), getSupplierLinkedProductCount(id), useStock ? getSupplierProducts(id) : [],
  ]);
  const restock = products.filter((product) => product.stock_quantity <= product.low_stock_threshold);
  const out = restock.filter((product) => product.stock_quantity === 0).length;
  const restockPreview = restock.slice(0, 20)
    .map((product) => `• ${product.name.slice(0, 60)}${product.sku ? ` (${product.sku.slice(0, 24)})` : ""}`);
  const restockMessage = ["Hola, quisiera consultar disponibilidad para reponer estos productos:", ...restockPreview].join("\n");
  const waLink = supplier.phone ? `https://wa.me/${supplier.phone.slice(1)}` : null;
  return (
    <div className="space-y-5">
      <Link className={linkButtonClass} href="/suppliers">Volver a proveedores</Link>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="break-words text-2xl font-bold">{supplier.name}</h2>
          {!supplier.is_active && <p className="mt-1 text-sm text-muted">Proveedor inactivo</p>}
        </div>
        {supplier.is_active && <Link className={primaryLinkClass} href={`/suppliers/purchases/new?supplier=${id}`}>Registrar compra</Link>}
      </header>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className={panelClass}>
          <h3 className="mb-4 font-bold">Datos del proveedor</h3>
          <SupplierForm supplier={supplier} />
        </section>
        <div className="space-y-4">
          <section className={`${panelClass} space-y-3`}>
            <h3 className="font-bold">Productos vinculados</h3>
            <p className="text-sm text-muted">{linkedProducts} {linkedProducts === 1 ? "producto vinculado" : "productos vinculados"}</p>
            <div className="flex flex-wrap gap-2">
              <Link className={linkButtonClass} href={`/products?supplier=${id}`}>Abrir catálogo</Link>
              {waLink && <a className={linkButtonClass} href={waLink} rel="noreferrer" target="_blank">WhatsApp</a>}
            </div>
            {useStock && (
              <div className="flex flex-wrap gap-2">
                <Link className={linkButtonClass} href={`/products?supplier=${id}&stock=out&active=1`}>Sin stock ({out})</Link>
                <Link className={linkButtonClass} href={`/products?supplier=${id}&stock=low&active=1`}>Stock bajo ({restock.length - out})</Link>
                {waLink && restock.length > 0 && (
                  <>
                    <a className={linkButtonClass} href={`${waLink}?text=${encodeURIComponent(restockMessage)}`} rel="noreferrer" target="_blank">Preparar pedido por WhatsApp</a>
                    {restock.length > restockPreview.length && <p className="text-xs text-muted">El mensaje incluye los primeros {restockPreview.length} productos que requieren reposición.</p>}
                  </>
                )}
              </div>
            )}
          </section>
          <section className={`${panelClass} space-y-3`}>
            <h3 className="font-bold">Estado del proveedor</h3>
            <SupplierStatusForm canDelete={count === 0 && linkedProducts === 0} supplier={supplier} />
          </section>
        </div>
      </div>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold">Compras recientes</h3>
          <div className="flex flex-wrap gap-2">
            <Link className={linkButtonClass} href={`/suppliers/payables?supplier=${id}`}>Cuentas por pagar</Link>
            <Link className={linkButtonClass} href={`/suppliers/purchases?supplier=${id}`}>Historial completo ({count})</Link>
          </div>
        </div>
        <PurchaseList purchases={entries.slice(0, 5)} />
      </section>
    </div>
  );
}
