import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getSupplierProducts, getSuppliers, getSuppliersContext } from "@/features/suppliers/data";
import { inputClass, linkButtonClass, panelClass, primaryLinkClass, SupplierEmpty, SupplierNav, SupplierPagination, supplierPage } from "@/features/suppliers/ui";
import { supplierListSize } from "@/features/suppliers/types";

function searchText(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export default async function SuppliersPage({ searchParams }: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const { useStock } = await getSuppliersContext();
  const [filters, suppliers, products] = await Promise.all([
    searchParams, getSuppliers(), getSupplierProducts(undefined, true),
  ]);
  const search = typeof filters.q === "string" ? filters.q.slice(0, 160) : "";
  const query = searchText(search.trim());
  const status = filters.status === "inactive" || filters.status === "all" ? filters.status : "active";
  const page = supplierPage(filters.page);
  const matching = suppliers.filter((supplier) => {
    if (status !== "all" && supplier.is_active !== (status === "active")) return false;
    return [supplier.name, supplier.contact_name, supplier.tax_id, supplier.phone, supplier.email]
      .some((value) => value && searchText(value).includes(query));
  });
  const entries = matching.slice((page - 1) * supplierListSize, page * supplierListSize);
  const counts = new Map<string, { total: number; low: number; out: number }>();
  for (const product of products) {
    if (!product.supplier_id) continue;
    const count = counts.get(product.supplier_id) ?? { total: 0, low: 0, out: 0 };
    count.total++;
    if (product.stock_quantity === 0) count.out++;
    else if (product.stock_quantity <= product.low_stock_threshold) count.low++;
    counts.set(product.supplier_id, count);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Proveedores</h2>
        <Link className={primaryLinkClass} href="/suppliers/new">Nuevo proveedor</Link>
      </header>
      <SupplierNav active="directory" />
      <form className={`${panelClass} grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end`}>
        <label className="text-sm font-semibold">Buscar proveedor
          <input className={inputClass} defaultValue={search} maxLength={160} name="q" placeholder="Nombre, contacto, teléfono o RIF" />
        </label>
        <label className="text-sm font-semibold">Estado
          <select className={inputClass} defaultValue={status} name="status">
            <option value="active">Activos</option><option value="inactive">Inactivos</option><option value="all">Todos</option>
          </select>
        </label>
        <Button type="submit">Filtrar</Button>
      </form>
      {!entries.length && <SupplierEmpty>No hay proveedores para esta búsqueda.</SupplierEmpty>}
      <div className="grid gap-3 md:grid-cols-2">
        {entries.map((supplier) => {
          const count = counts.get(supplier.id) ?? { total: 0, low: 0, out: 0 };
          return (
            <article className={`${panelClass} space-y-3 break-words`} key={supplier.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Link className="font-bold text-brand-strong" href={`/suppliers/${supplier.id}`}>{supplier.name}</Link>
                {!supplier.is_active && <span className="rounded-full border px-2 py-1 text-xs text-muted">Inactivo</span>}
              </div>
              {(supplier.contact_name || supplier.phone || supplier.tax_id) && (
                <p className="text-sm text-muted">{[supplier.contact_name, supplier.phone, supplier.tax_id].filter(Boolean).join(" · ")}</p>
              )}
              <p className="text-sm text-muted">
                {count.total} {count.total === 1 ? "producto activo" : "productos activos"}
                {useStock && ` · ${count.out} sin stock · ${count.low} con stock bajo`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Link className={linkButtonClass} href={`/products?supplier=${supplier.id}`}>Ver productos</Link>
                {supplier.phone && <a className={linkButtonClass} href={`https://wa.me/${supplier.phone.slice(1)}`} rel="noreferrer" target="_blank">WhatsApp</a>}
              </div>
            </article>
          );
        })}
      </div>
      <SupplierPagination count={matching.length} page={page} href="/suppliers" filters={{ q: search, status }} />
    </div>
  );
}
