import { randomUUID } from "node:crypto";
import Link from "next/link";
import { getPaymentMethods } from "@/features/catalog/data";
import { getPayable, getSuppliersContext } from "@/features/suppliers/data";
import { PayablePaymentForm } from "@/features/suppliers/forms";
import { linkButtonClass, panelClass, PayableBadge, purchaseAmount } from "@/features/suppliers/ui";

export default async function PayablePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ abono?: string }>;
}) {
  const { id } = await params;
  const [account, { today, timeZone }, filters] = await Promise.all([getPayable(id), getSuppliersContext(), searchParams]);
  const pending = Number(account.balance) > 0;
  const methods = pending ? (await getPaymentMethods()).filter((method) => method.is_active) : [];
  const purchase = account.purchases;
  const paymentDate = new Intl.DateTimeFormat("es-VE", { dateStyle: "medium", timeZone });
  const payments = [...account.payable_payments].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link className={linkButtonClass} href="/suppliers/payables">Volver a cuentas por pagar</Link>
      <section className={`${panelClass} space-y-4`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 break-words">
            <h2 className="text-2xl font-bold">Factura {purchase.invoice_number}</h2>
            <p className="text-sm text-muted">{purchase.suppliers.name} · Vence {account.due_date}</p>
          </div>
          <PayableBadge account={account} today={today} />
        </div>
        <div className="grid grid-cols-2 gap-3 border-t pt-4">
          <div><p className="text-sm text-muted">Total de la compra</p><p className="text-lg font-semibold tabular-nums">{purchaseAmount(account.total, purchase.currency_code)}</p></div>
          <div><p className="text-sm text-muted">Saldo pendiente</p><p className="text-lg font-bold tabular-nums">{purchaseAmount(account.balance, purchase.currency_code)}</p></div>
        </div>
        <Link className={linkButtonClass} href={`/suppliers/purchases/${purchase.id}`}>Ver factura de compra</Link>
      </section>
      {payments.some((payment) => payment.id === filters.abono) && (
        <p className="rounded-xl bg-accent p-3 text-sm text-brand-strong" role="status">Abono registrado correctamente.</p>
      )}
      {pending && (
        <section className={`${panelClass} space-y-3`}>
          <h3 className="font-bold">Nuevo abono</h3>
          {methods.length ? (
            <PayablePaymentForm balance={account.balance} currency={purchase.currency_code} id={account.id} methods={methods} requestId={randomUUID()} />
          ) : (
            <p className="text-sm text-muted">Activa un método de pago en <Link className="font-semibold text-brand-strong" href="/settings">Configuración</Link> para registrar el abono.</p>
          )}
        </section>
      )}
      <section className={`${panelClass} space-y-3`}>
        <h3 className="font-bold">Historial de abonos</h3>
        {!payments.length ? <p className="text-sm text-muted">Todavía no hay abonos.</p> : (
          <ul className="divide-y">
            {payments.map((payment) => (
              <li className="flex flex-wrap justify-between gap-2 py-3" key={payment.id}>
                <div className="min-w-0 break-words">
                  <p className="font-semibold">{payment.payment_method}</p>
                  <time className="text-sm text-muted" dateTime={payment.created_at}>{paymentDate.format(new Date(payment.created_at))}</time>
                  {payment.notes && <p className="text-sm text-muted">{payment.notes}</p>}
                </div>
                <strong className="tabular-nums">{purchaseAmount(payment.amount, purchase.currency_code)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
