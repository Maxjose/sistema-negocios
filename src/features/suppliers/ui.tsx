import Link from "next/link";
import type { Payable, Purchase } from "./types";
import { supplierListSize } from "./types";

export const inputClass = "mt-1 min-h-11 w-full min-w-0 rounded-xl border bg-surface px-3 text-sm";
export const panelClass = "rounded-2xl border bg-surface p-5";
export const linkButtonClass = "inline-flex min-h-11 items-center justify-center rounded-xl border bg-surface px-4 text-sm font-semibold hover:bg-accent";
export const primaryLinkClass = "inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-strong";

export function SupplierNav({ active }: { active: "directory" | "purchases" | "payables" }) {
  const links = [
    { key: "directory", href: "/suppliers", label: "Directorio" },
    { key: "purchases", href: "/suppliers/purchases", label: "Compras" },
    { key: "payables", href: "/suppliers/payables", label: "Cuentas por pagar" },
  ];
  return (
    <nav aria-label="Módulo de proveedores" className="flex flex-wrap gap-2">
      {links.map(({ key, href, label }) => (
        <Link aria-current={active === key ? "page" : undefined} className={`${linkButtonClass} ${active === key ? "border-brand text-brand-strong" : ""}`} href={href} key={key}>{label}</Link>
      ))}
    </nav>
  );
}

export function SupplierEmpty({ children }: { children: React.ReactNode }) {
  return <p className={`${panelClass} text-sm text-muted`}>{children}</p>;
}

export function supplierPage(value?: string) {
  return value && /^\d{1,5}$/.test(value) ? Math.max(1, Number(value)) : 1;
}

export function SupplierPagination({ count, page, href, filters }: {
  count: number; page: number; href: string; filters: Record<string, string>;
}) {
  const pages = Math.max(1, Math.ceil(count / supplierListSize));
  if (pages === 1 && page === 1) return null;
  const path = (number: number) => `${href}?${new URLSearchParams({ ...filters, page: String(number) })}`;
  return (
    <nav aria-label="Paginación" className="flex flex-wrap items-center gap-3">
      {page > 1 && <Link href={path(Math.min(pages, page - 1))} className={linkButtonClass}>Anterior</Link>}
      <span className="text-sm text-muted">Página {Math.min(page, pages)} de {pages}</span>
      {page < pages && <Link href={path(page + 1)} className={linkButtonClass}>Siguiente</Link>}
    </nav>
  );
}

export function purchaseAmount(value: string, currency: string) {
  return new Intl.NumberFormat("es-VE", {
    style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(value as `${number}`);
}

export function PayableBadge({ account, today }: { account: Pick<Payable, "balance" | "due_date">; today: string }) {
  if (Number(account.balance) === 0) return <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-brand-strong">Pagada</span>;
  if (account.due_date < today) return <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800">Vencida</span>;
  return <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">Pendiente</span>;
}

export function PurchaseList({ purchases }: { purchases: Purchase[] }) {
  if (!purchases.length) return <SupplierEmpty>No hay compras para esta selección.</SupplierEmpty>;
  return (
    <ul className="divide-y rounded-2xl border bg-surface">
      {purchases.map((purchase) => (
        <li key={purchase.id}>
          <Link className="grid gap-2 rounded-xl p-4 hover:bg-accent sm:grid-cols-[1fr_auto]" href={`/suppliers/purchases/${purchase.id}`}>
            <div className="min-w-0 break-words">
              <p className="font-semibold">Factura {purchase.invoice_number}</p>
              <p className="text-sm text-muted">{purchase.suppliers.name} · {purchase.purchased_on}</p>
            </div>
            <div className="sm:text-right">
              <p className="font-semibold tabular-nums">{purchaseAmount(purchase.total, purchase.currency_code)}</p>
              <p className="text-sm text-muted">{purchase.payment_type === "cash" ? "Contado" : "Crédito"}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
