import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getPurchases, getSupplierOptions } from "@/features/suppliers/data";
import { inputClass, panelClass, primaryLinkClass, PurchaseList, SupplierNav, SupplierPagination, supplierPage } from "@/features/suppliers/ui";

export default async function PurchasesPage({ searchParams }: {
  searchParams: Promise<{ supplier?: string; page?: string }>;
}) {
  const [options, filters] = await Promise.all([getSupplierOptions(), searchParams]);
  const supplier = options.find((entry) => entry.id === filters.supplier);
  const page = supplierPage(filters.page);
  const { entries, count } = await getPurchases(supplier?.id, page);
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Compras</h2>
        <Link className={primaryLinkClass} href={supplier?.is_active ? `/suppliers/purchases/new?supplier=${supplier.id}` : "/suppliers/purchases/new"}>Registrar compra</Link>
      </header>
      <SupplierNav active="purchases" />
      <form className={`${panelClass} flex flex-wrap items-end gap-3`}>
        <label className="min-w-0 grow text-sm font-semibold sm:max-w-xs">Proveedor
          <select className={inputClass} defaultValue={supplier?.id ?? ""} name="supplier">
            <option value="">Todos los proveedores</option>
            {options.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <Button type="submit">Filtrar</Button>
      </form>
      <PurchaseList purchases={entries} />
      <SupplierPagination count={count} page={page} href="/suppliers/purchases" filters={{ supplier: supplier?.id ?? "" }} />
    </div>
  );
}
