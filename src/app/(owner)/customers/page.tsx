import Link from "next/link";
import { CircleDollarSign, MessageCircle } from "lucide-react";
import { CustomerEditForm } from "@/features/customers/customer-form";
import { CustomerCreateDialog } from "@/features/customers/customer-create-dialog";
import { CustomerSearchList } from "@/features/customers/customer-search-list";
import { getCustomers } from "@/features/customers/data";
import { toggleCustomer } from "@/features/customers/actions";
import { getBusinessFeatures } from "@/features/catalog/data";

export default async function CustomersPage() {
  const [customers, features] = await Promise.all([getCustomers(), getBusinessFeatures()]);
  return <div className="mx-auto max-w-6xl">
    <div className="flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-semibold text-brand">Relaciones comerciales</p><h2 className="text-2xl font-bold">Clientes</h2><p className="mt-1 text-sm text-muted">Datos de contacto y estado de cada cliente.</p></div><div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">{features.enable_credits && <Link className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border bg-surface px-2 text-xs font-semibold text-foreground transition hover:bg-accent sm:min-h-11 sm:w-auto sm:gap-2 sm:px-4 sm:text-sm" href="/receivables"><CircleDollarSign className="size-4" /> Cuentas por cobrar</Link>}<CustomerCreateDialog /></div></div>
    <CustomerSearchList
      entries={customers.map((customer) => {
        const whatsappNumber = customer.phone?.replace(/\D/g, "");
        return {
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          row: (
            <article className="px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-semibold">{customer.name}</p>
                  <p className="text-sm text-muted">{[customer.phone, customer.email].filter(Boolean).join(" · ") || "Sin datos de contacto"}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {whatsappNumber && <a aria-label={`Abrir WhatsApp de ${customer.name}`} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#25D366]/15 px-3 text-sm font-semibold text-[#128C4A] transition hover:bg-[#25D366]/25 dark:text-[#5ee58d]" href={`https://wa.me/${whatsappNumber}`} rel="noreferrer" target="_blank"><MessageCircle className="size-4" /> WhatsApp</a>}
                  <form action={toggleCustomer.bind(null, customer.id, !customer.is_active)}><button className={customer.is_active ? "min-h-10 rounded-xl border bg-surface px-3 text-sm font-semibold text-foreground hover:bg-accent" : "min-h-10 rounded-xl bg-brand px-3 text-sm font-semibold text-white"} type="submit">{customer.is_active ? "Desactivar" : "Activar"}</button></form>
                </div>
              </div>
              <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-brand">Editar datos del cliente</summary>
                <CustomerEditForm customer={customer} />
              </details>
            </article>
          ),
        };
      })}
    />
  </div>;
}
