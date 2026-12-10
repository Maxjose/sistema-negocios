import Link from "next/link";
import { formatQuantity, unitPriceSuffix } from "@/features/catalog/measurement";
import { formatUnitPrice } from "@/lib/money";
import { getPurchase } from "@/features/suppliers/data";
import { linkButtonClass, panelClass, purchaseAmount } from "@/features/suppliers/ui";

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const purchase = await getPurchase(id);
  const payable = Array.isArray(purchase.payables) ? purchase.payables[0] : purchase.payables;
  return (
    <div className="space-y-5">
      <Link className={linkButtonClass} href="/suppliers/purchases">Volver a compras</Link>
      <section className={`${panelClass} space-y-4`}>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 break-words">
            <h2 className="text-2xl font-bold">Factura {purchase.invoice_number}</h2>
            <Link className="text-sm font-semibold text-brand-strong" href={`/suppliers/${purchase.suppliers.id}`}>{purchase.suppliers.name}</Link>
            <p className="text-sm text-muted">{purchase.purchased_on} · {purchase.payment_type === "cash" ? "Contado" : "Crédito"} · {purchase.currency_code}</p>
          </div>
          <div className="text-right">
            <p className="text-sm text-muted">Total</p>
            <p className="text-2xl font-bold tabular-nums">{purchaseAmount(purchase.total, purchase.currency_code)}</p>
          </div>
        </header>
        {payable && <Link className={linkButtonClass} href={`/suppliers/payables/${payable.id}`}>Ver cuenta por pagar</Link>}
        {purchase.notes && <p className="whitespace-pre-wrap break-words text-sm text-muted">{purchase.notes}</p>}
        <ul className="divide-y border-t">
          {purchase.purchase_items.map((item) => (
            <li className="flex flex-wrap justify-between gap-2 py-3" key={item.id}>
              <div className="min-w-0 break-words">
                <p className="font-semibold">{item.product_name}</p>
                <p className="text-sm text-muted">{formatQuantity(item.quantity, item.sale_unit)} · {formatUnitPrice(item.unit_cost, purchase.currency_code)}{unitPriceSuffix(item.sale_unit)}</p>
              </div>
              <strong className="tabular-nums">{purchaseAmount(item.subtotal, purchase.currency_code)}</strong>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
