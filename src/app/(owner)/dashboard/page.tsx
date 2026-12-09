import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { getBusinessFeatures } from "@/features/catalog/data";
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
  const [report, previous] = await Promise.all([
    getBusinessReport(range.from, range.to),
    getBusinessReport(range.previousFrom, range.previousTo),
  ]);
  const daily = range.period === "today";
  const inventoryCards = [
    { label: "Productos sin stock", count: report.inventory.out_of_stock, stock: "out", color: "text-red-700" },
    { label: "Productos con bajo stock", count: report.inventory.low_stock, stock: "low", color: "text-amber-700" },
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
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {inventoryCards.map(({ label, count, stock, color }) => (
              <Link
                className="flex items-center justify-between gap-3 rounded-2xl border bg-surface p-5 hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                href={`/products?stock=${stock}&active=1`}
                key={stock}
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
