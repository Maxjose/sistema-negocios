import { formatQuantity, unitPriceSuffix } from "@/features/catalog/measurement";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { notFound } from "next/navigation";

import { ConfirmSubmitButton } from "@/components/ui/confirm-submit-button";
import { invoiceWhatsappUrl } from "@/features/customers/whatsapp";
import { voidSale } from "@/features/sales/actions";
import { getReceiptBusiness, getSale } from "@/features/sales/data";
import { PrintReceiptButton } from "@/features/sales/print-receipt-button";
import { formatMoney, formatUnitPrice } from "@/lib/money";
import { convertSaleEquivalent, formatCurrencyAmount } from "@/features/currency/conversion";
import { requireBusinessMember } from "@/lib/auth/session";
import { parseCartSlot } from "@/features/sales/cart-drafts";

export default async function SaleDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ continuar?: string }>;
}) {
  const profile = await requireBusinessMember();
  const isOwner = profile.role === "owner";
  const { id } = await params;
  const resume = parseCartSlot((await searchParams).continuar);
  const [sale, business] = await Promise.all([getSale(id), getReceiptBusiness()]);
  if (!sale) notFound();

  const saleNumber = `V-${String(sale.sale_number).padStart(6, "0")}`;
  const soldAt = new Intl.DateTimeFormat("es-VE", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: business.timezone,
  }).format(new Date(sale.sold_at));
  const money = (amount: number) => formatMoney(amount, business.currency_code);
  const formatCash = (amount: number, currency: string) =>
    currency === business.currency_code ? money(amount) : formatCurrencyAmount(amount, currency);
  const hasMultiplePayments = (sale.sale_payments?.length ?? 0) > 1;
  const cashPayments = (sale.sale_payments ?? []).flatMap((payment) =>
    payment.cash_received != null && payment.change_given != null && payment.cash_currency
      ? [{
          id: payment.id,
          method: payment.payment_method_name,
          due: payment.cash_due == null ? null : Number(payment.cash_due),
          received: Number(payment.cash_received),
          change: Number(payment.change_given),
          currency: payment.cash_currency,
        }]
      : [],
  );
  const items = (sale.sale_items ?? []).map((item) => ({
    ...item,
    displayName: item.presentation_name && item.units_per_presentation
      ? `${item.product_name} (${item.presentation_name} × ${item.units_per_presentation})`
      : item.product_name,
    displayQuantity: item.quantity / (item.units_per_presentation ?? 1),
  }));
  const conversionSale = {
    total: Number(sale.total),
    discount: Number(sale.discount),
    lines: items.map((item) => ({
      unitPrice: item.unit_price,
      quantity: item.displayQuantity,
      saleUnit: item.sale_unit,
      subtotal: Number(item.subtotal),
    })),
  };
  const equivalents = (sale.sale_exchange_rates ?? []).map((snapshot) => {
    const rate = {
      currency: snapshot.quote_currency,
      rate: Number(snapshot.rate),
      increment: Number(snapshot.rounding_increment),
    };
    return {
      currency: rate.currency,
      amount: convertSaleEquivalent(conversionSale, rate, snapshot.rounding_strategy),
      rate: rate.rate,
      source: snapshot.source,
      effectiveDate: snapshot.effective_date,
    };
  });
  const whatsappUrl = sale.customer_name && sale.customers?.phone
    ? invoiceWhatsappUrl({
        businessName: business.name,
        currency: business.currency_code,
        customerName: sale.customer_name,
        date: soldAt,
        items: items.map((item) => ({
          name: item.displayName,
          quantity: item.displayQuantity,
          sale_unit: item.sale_unit,
          subtotal: Number(item.subtotal),
        })),
        paymentMethod: sale.payment_method_name,
        phone: sale.customers.phone,
        saleNumber: sale.sale_number,
        total: Number(sale.total),
        equivalents: equivalents.map(({ currency, amount }) => ({ currency, amount })),
        cashPayments,
      })
    : null;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="print:hidden">
        <Link className="inline-flex items-center gap-2 text-sm font-semibold text-brand" href="/sales">
          <ArrowLeft className="size-4" /> Volver a ventas
        </Link>
        <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
          <div><p className="text-sm text-muted">Detalle de venta</p><h2 className="text-2xl font-bold">{saleNumber}</h2></div>
          <div className="flex flex-wrap items-center gap-2">
            {resume !== undefined && (
              <Link className="inline-flex min-h-10 items-center rounded-xl bg-brand px-4 text-sm font-semibold text-white" href={`/sales/new?carrito=${resume + 1}`}>
                Continuar venta {resume + 1}
              </Link>
            )}
            {whatsappUrl && (
              <a className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#25D366]/15 px-4 text-sm font-semibold text-[#128C4A] transition hover:bg-[#25D366]/25 dark:text-[#5ee58d]" href={whatsappUrl} rel="noreferrer" target="_blank">
                <MessageCircle className="size-4" /> Enviar por WhatsApp
              </a>
            )}
            <PrintReceiptButton />
            <span className={sale.status === "completed" ? "rounded-full bg-accent px-3 py-1 text-sm font-semibold text-brand" : "rounded-full bg-red-50 px-3 py-1 text-sm font-semibold text-red-700"}>
              {sale.status === "completed" ? "Completada" : "Anulada"}
            </span>
          </div>
        </div>
      </div>

      <article className="receipt mt-7 overflow-hidden rounded-2xl border bg-surface">
        <header className="receipt-header flex flex-col gap-5 border-b p-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            {business.logo_url ? (
              <Image alt={`Logo de ${business.name}`} className="size-16 shrink-0 rounded-2xl object-contain" height={64} src={business.logo_url} unoptimized width={64} />
            ) : (
              <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-accent text-2xl font-bold text-brand">{business.name.charAt(0).toUpperCase()}</div>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold">{business.name}</h1>
              {business.address && <p className="mt-1 text-sm text-muted">{business.address}</p>}
              {(business.contact_phone || business.contact_email) && <p className="text-sm text-muted">{[business.contact_phone, business.contact_email].filter(Boolean).join(" · ")}</p>}
            </div>
          </div>
          <div className="sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Comprobante de venta</p>
            <p className="mt-1 text-xl font-bold">{saleNumber}</p>
            <p className="mt-1 text-sm text-muted">{soldAt}</p>
          </div>
        </header>

        <div className="grid gap-4 border-b p-6 sm:grid-cols-2">
          <div><p className="text-xs font-semibold uppercase text-muted">Cliente</p><p className="mt-1 font-semibold">{sale.customer_name ?? "Cliente general"}</p></div>
          <div><p className="text-xs font-semibold uppercase text-muted">Realizada por</p><p className="mt-1 font-semibold">{sale.seller_name}</p></div>
          <div className="sm:text-right"><p className="text-xs font-semibold uppercase text-muted">Estado</p><p className="mt-1 font-semibold">{sale.status === "completed" ? "Pagada" : "Anulada"}</p></div>
        </div>

        <div className="p-6">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs uppercase text-muted">
              <tr><th className="pb-3">Producto</th><th className="pb-3 text-center">Cant.</th><th className="pb-3 text-right">Precio</th><th className="pb-3 text-right">Subtotal</th></tr>
            </thead>
            <tbody className="divide-y">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="py-3 pr-2 font-semibold">{item.displayName}{item.product_sku && <span className="block text-xs font-normal text-muted">SKU: {item.product_sku}</span>}</td>
                  <td className="py-3 text-center">{formatQuantity(item.displayQuantity, item.sale_unit)}</td>
                  <td className="py-3 text-right">{formatUnitPrice(item.unit_price, business.currency_code)}{unitPriceSuffix(item.sale_unit)}</td>
                  <td className="py-3 text-right font-semibold">{money(Number(item.subtotal))}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="ml-auto mt-6 max-w-xs space-y-2 text-sm">
            <div className="flex justify-between gap-6"><span className="text-muted">Subtotal</span><span>{money(Number(sale.subtotal))}</span></div>
            {Number(sale.discount) > 0 && <div className="flex justify-between gap-6"><span className="text-muted">Descuento</span><span>-{money(Number(sale.discount))}</span></div>}
            <div className="flex justify-between gap-6 border-t pt-3 text-lg font-bold"><span>Total</span><span>{money(Number(sale.total))}</span></div>
            {equivalents.map((equivalent) => <div className="flex justify-between gap-6 text-sm" key={equivalent.currency}><span className="text-muted">Equivalente {equivalent.currency}</span><strong>{formatCurrencyAmount(equivalent.amount, equivalent.currency)}</strong></div>)}
          </div>

          {equivalents.length > 0 && <div className="mt-5 rounded-xl border p-4"><p className="text-xs font-semibold uppercase text-muted">Tasas aplicadas a esta venta</p><div className="mt-2 space-y-1">{equivalents.map((equivalent) => <p className="text-xs text-muted" key={equivalent.currency}>1 {business.currency_code} = {equivalent.rate.toLocaleString("es-VE", { maximumFractionDigits: 8 })} {equivalent.currency} · {equivalent.source}{equivalent.effectiveDate ? ` · ${equivalent.effectiveDate}` : ""}</p>)}</div></div>}

          <div className="receipt-payment mt-7 grid gap-4 rounded-xl bg-accent p-4 sm:grid-cols-2">
            <div><p className="text-xs font-semibold uppercase text-muted">Método de pago</p><p className="mt-1 font-semibold">{sale.payment_method_name}</p></div>
            {sale.sale_payments && sale.sale_payments.length > 1 && <div>{sale.sale_payments.map((payment) => <div className="flex justify-between gap-3 text-sm" key={payment.id}><span>{payment.payment_method_name}</span><strong>{money(Number(payment.amount))}</strong></div>)}</div>}
          </div>
          {cashPayments.map((payment) => (
            <dl className="mt-3 grid gap-2 rounded-xl border p-4 text-sm" key={payment.id}>
              {(cashPayments.length > 1 || hasMultiplePayments) && <div className="font-semibold"><dt className="sr-only">Método</dt><dd>{payment.method}</dd></div>}
              {hasMultiplePayments && payment.due != null && payment.currency !== business.currency_code && (
                <div className="flex justify-between gap-3 text-muted"><dt>Por cobrar en efectivo</dt><dd>{formatCash(payment.due, payment.currency)}</dd></div>
              )}
              <div className="flex justify-between gap-3"><dt>Efectivo recibido</dt><dd>{formatCash(payment.received, payment.currency)}</dd></div>
              <div className="flex justify-between gap-3 font-semibold"><dt>Vuelto</dt><dd>{formatCash(payment.change, payment.currency)}</dd></div>
            </dl>
          ))}
          {sale.note && <div className="mt-5"><p className="text-xs font-semibold uppercase text-muted">Nota</p><p className="mt-1 text-sm">{sale.note}</p></div>}
          <p className="receipt-thanks mt-8 text-center text-sm text-muted">Gracias por su compra.</p>
        </div>
      </article>

      {isOwner && <section className="mt-5 grid gap-3 rounded-2xl border bg-surface p-5 print:hidden sm:grid-cols-2">
        <div><p className="text-xs text-muted">Costo total</p><p className="font-semibold">{money(Number(sale.total_cost))}</p></div>
        <div><p className="text-xs text-muted">Ganancia bruta</p><p className="font-semibold">{money(Number(sale.gross_profit))}</p></div>
      </section>}

      {isOwner && sale.status === "completed" ? (
        <section className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-5 print:hidden">
          <h3 className="font-bold text-red-800">Anular venta</h3>
          <p className="mt-1 text-sm text-red-700">La operación quedará registrada y, cuando corresponda, restaurará existencias.</p>
          <form action={voidSale.bind(null, sale.id)} className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input className="h-11 flex-1 rounded-xl border border-red-200 bg-white px-3 text-slate-900" minLength={3} name="reason" placeholder="Motivo de anulación" required />
            <ConfirmSubmitButton className="bg-red-700 text-white" confirmMessage="¿Anular esta venta? Esta acción quedará registrada." pendingLabel="Anulando...">Anular venta</ConfirmSubmitButton>
          </form>
        </section>
      ) : sale.status === "voided" ? (
        <section className="mt-6 rounded-2xl bg-red-50 p-5 text-sm text-red-800 print:hidden"><strong>Motivo:</strong> {sale.void_reason}</section>
      ) : null}
    </div>
  );
}
