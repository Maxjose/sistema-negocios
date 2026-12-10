import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import type { InventoryStats } from "@/features/catalog/inventory-stats";
import { activeConversionRates, roundConverted } from "@/features/currency/conversion";
import { CurrencyEquivalents } from "@/features/currency/currency-equivalents";
import type { CurrencyDisplayConfig } from "@/features/currency/types";
import { formatMoney } from "@/lib/money";

const percent = new Intl.NumberFormat("es-VE", { style: "percent", maximumFractionDigits: 1 });
const cardClass = "min-w-0 rounded-xl border p-3 sm:p-4";
const gridClass = "grid gap-3 min-[360px]:grid-cols-2 xl:grid-cols-3";

function Stat({ label, value, children, href, selected, valueClass = "" }: {
  label: string;
  value: string | number;
  children?: ReactNode;
  href?: string;
  selected?: boolean;
  valueClass?: string;
}) {
  const content = (
    <>
      <span className="block text-sm font-medium text-muted">{label}</span>
      <strong className={`mt-1 block break-words text-xl font-bold tabular-nums ${valueClass}`}>{value}</strong>
      {children && <div className="mt-1 text-xs text-muted">{children}</div>}
    </>
  );

  if (!href) return <div className={`${cardClass} bg-background`}>{content}</div>;
  return (
    <Link
      aria-current={selected ? "true" : undefined}
      aria-label={`${label}, ${value}`}
      className={`${cardClass} flex justify-between gap-2 hover:border-brand focus-visible:outline-2 focus-visible:outline-brand ${selected ? "border-brand bg-accent" : "bg-background"}`}
      href={href}
      scroll={false}
    >
      <div className="min-w-0">{content}</div>
      <ArrowRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
    </Link>
  );
}

type FilterLinks = Record<"active" | "low" | "out", { href: string; selected: boolean }>;

export function InventoryStatsCards({ stats, currencyConfig, links }: {
  stats: InventoryStats;
  currencyConfig: CurrencyDisplayConfig;
  links: FilterLinks;
}) {
  const { activeCount, inactiveCount, inventory, catalogMargin } = stats;
  if (!inventory) {
    return (
      <div className={gridClass}>
        <Stat label="Productos activos" value={activeCount} {...links.active} />
        <Stat label="Productos inactivos" value={inactiveCount} />
        <Stat label="Margen promedio de catálogo" value={catalogMargin === null ? "—" : percent.format(catalogMargin)} />
      </div>
    );
  }

  const rates = activeConversionRates(currencyConfig);
  const moneyCards = [
    { label: "Costo total del inventario", amount: inventory.cost },
    { label: "Valor de venta estimado", amount: inventory.saleValue },
    { label: "Ganancia potencial", amount: inventory.profit, margin: inventory.margin },
  ];

  return (
    <>
      <div className={gridClass}>
        {moneyCards.map(({ label, amount, margin }) => (
          <Stat key={label} label={label} value={formatMoney(amount, currencyConfig.baseCurrency)}>
            <CurrencyEquivalents values={rates.map(({ currency, rate, increment }) => ({
              currency,
              amount: roundConverted(amount, rate, increment),
            }))} />
            {margin != null && (
              <p>Margen estimado {percent.format(margin)}</p>
            )}
          </Stat>
        ))}
        <Stat label="Productos activos" value={activeCount} {...links.active}>
          {inventory.availableCount} disponibles · {inactiveCount} inactivos
        </Stat>
        <Stat label="Stock bajo" value={inventory.lowStockCount} valueClass="text-amber-700 dark:text-amber-300" {...links.low} />
        <Stat label="Productos agotados" value={inventory.outOfStockCount} valueClass="text-red-700 dark:text-red-300" {...links.out} />
      </div>
      {inventory.missingCostCount > 0 && (
        <p className="mt-3 text-sm text-muted">
          {inventory.missingCostCount === 1
            ? "Hay 1 producto con existencias y costo en cero."
            : `Hay ${inventory.missingCostCount} productos con existencias y costo en cero.`}
        </p>
      )}
    </>
  );
}
