import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getPayables, getSupplierOptions, getSuppliersContext, type PayableStatus } from "@/features/suppliers/data";
import { inputClass, panelClass, PayableBadge, purchaseAmount, SupplierEmpty, SupplierNav, SupplierPagination, supplierPage } from "@/features/suppliers/ui";

export default async function PayablesPage({ searchParams }: {
  searchParams: Promise<{ supplier?: string; status?: string; page?: string }>;
}) {
  const [{ today }, options, filters] = await Promise.all([getSuppliersContext(), getSupplierOptions(), searchParams]);
  const supplier = options.find((entry) => entry.id === filters.supplier);
  const status: PayableStatus = filters.status === "paid" || filters.status === "overdue" || filters.status === "all" ? filters.status : "open";
  const page = supplierPage(filters.page);
  const { entries, count } = await getPayables(status, supplier?.id, page);

  return (
    <div className="space-y-5">
      <h2 className="text-2xl font-bold">Cuentas por pagar</h2>
      <SupplierNav active="payables" />
      <form className={`${panelClass} grid gap-3 sm:grid-cols-[1fr_11rem_auto] sm:items-end`}>
        <label className="text-sm font-semibold">Proveedor
          <select className={inputClass} defaultValue={supplier?.id ?? ""} name="supplier">
            <option value="">Todos los proveedores</option>
            {options.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">Estado
          <select className={inputClass} defaultValue={status} name="status">
            <option value="open">Con saldo</option><option value="overdue">Vencidas</option>
            <option value="paid">Pagadas</option><option value="all">Todas</option>
          </select>
        </label>
        <Button type="submit">Filtrar</Button>
      </form>
      {!entries.length ? <SupplierEmpty>No hay cuentas por pagar para esta selección.</SupplierEmpty> : (
        <ul className="divide-y rounded-2xl border bg-surface">
          {entries.map((account) => (
            <li key={account.id}>
              <Link className="grid gap-2 rounded-xl p-4 hover:bg-accent sm:grid-cols-[1fr_auto]" href={`/suppliers/payables/${account.id}`}>
                <div className="min-w-0 break-words">
                  <p className="font-semibold">{account.purchases.suppliers.name} · Factura {account.purchases.invoice_number}</p>
                  <p className="mt-1 text-sm text-muted">Vence {account.due_date}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold tabular-nums">{purchaseAmount(account.balance, account.purchases.currency_code)}</p>
                  <PayableBadge account={account} today={today} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <SupplierPagination count={count} page={page} href="/suppliers/payables" filters={{ supplier: supplier?.id ?? "", status }} />
    </div>
  );
}
