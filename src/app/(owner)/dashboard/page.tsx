import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { getActiveProductCount, getBusinessFeatures } from "@/features/catalog/data";
import { getBusinessReport } from "@/features/reports/data";
import { resolvePeriod } from "@/features/reports/period";
import { ReportView } from "@/features/reports/report-view";
import { getSalesBusinessContext } from "@/features/sales/data";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const [filters, business, features] = await Promise.all([
    searchParams,
    getSalesBusinessContext(),
    getBusinessFeatures(),
  ]);
  const range = resolvePeriod(filters, {
    defaultPeriod: "today",
    timeZone: business.timezone || "America/Caracas",
  });
  const [report, previous, activeProducts] = await Promise.all([
    getBusinessReport(range.from, range.to),
    getBusinessReport(range.previousFrom, range.previousTo),
    features.use_stock ? getActiveProductCount() : Promise.resolve(0),
  ]);
  const daily = range.period === "today";
  const inventoryCards = [
    { label: "Productos activos", count: activeProducts, href: "/products?active=1", color: "text-foreground" },
    { label: "Productos sin stock", count: report.inventory.out_of_stock, href: "/products?stock=out&active=1", color: "text-red-700" },
    { label: "Productos con bajo stock", count: report.inventory.low_stock, href: "/products?stock=low&active=1", color: "text-amber-700" },
  ];

  return (
    <div className="space-y-8">
      <section aria-labelledby="sales-summary-heading">
        <h2 className="text-2xl font-bold" id="sales-summary-heading">
          {daily ? "Resumen de hoy" : "Resumen del periodo"}
        </h2>
        <div className="mt-5">
          <ReportView compact daily={daily} previous={previous} report={report} />
        </div>
        <div className="mt-4 text-right">
          <Link className="text-sm font-semibold text-brand" href="/reports">
            Ver reporte completo →
          </Link>
        </div>
      </section>

      {features.use_stock && (
        <section aria-labelledby="inventory-heading">
          <h2 className="text-xl font-bold" id="inventory-heading">Inventario</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {inventoryCards.map(({ label, count, href, color }) => (
              <Link
                className="flex items-center justify-between gap-3 rounded-2xl border bg-surface p-5 hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                href={href}
                key={href}
              >
                <div>
                  <p className="text-sm text-muted">{label}</p>
                  <p className={`mt-1 text-2xl font-bold ${color}`}>{count}</p>
                </div>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-brand" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
