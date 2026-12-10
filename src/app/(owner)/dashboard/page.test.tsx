import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BusinessReport } from "@/features/reports/types";
import DashboardPage from "./page";

const { getStockEnabled } = vi.hoisted(() => ({ getStockEnabled: vi.fn() }));
const report: BusinessReport = {
  currency: "USD",
  timezone: "America/Caracas",
  from: "2026-09-01",
  to: "2026-09-01",
  summary: {
    total_sales: 25, total_cost: 15, gross_profit: 10, sale_count: 1,
    average_ticket: 25, units_sold: 1, weight_sold_kg: 0, volume_sold_l: 0,
  },
  daily: [],
  top_products: [],
  payment_methods: [],
  inventory: { product_count: 12, out_of_stock: 3, low_stock: 2, cost_value: 100 },
};

vi.mock("@/features/catalog/data", () => ({
  getBusinessFeatures: async () => ({ use_stock: getStockEnabled() }),
  getActiveProductCount: async () => 9,
}));
vi.mock("@/features/reports/data", () => ({ getBusinessReport: async () => report }));
vi.mock("@/features/sales/data", () => ({
  getSalesBusinessContext: async () => ({ timezone: "America/Caracas" }),
}));

afterEach(cleanup);

describe("Inicio", () => {
  it("shows three daily metrics and three inventory links", async () => {
    getStockEnabled.mockReturnValue(true);
    render(await DashboardPage({ searchParams: Promise.resolve({}) }));

    const summary = within(screen.getByRole("region", { name: "Resumen de hoy" }));
    expect(summary.getAllByRole("article")).toHaveLength(3);
    expect(summary.getAllByText(/vs\. ayer/)).toHaveLength(3);
    expect(summary.getByRole("link", { name: /ver reporte completo/i }).getAttribute("href")).toBe("/reports");

    const inventory = within(screen.getByRole("region", { name: "Inventario" }));
    expect(inventory.getAllByRole("link")).toHaveLength(3);
    expect(inventory.getByRole("link", { name: "Productos activos 9" }).getAttribute("href")).toBe("/products?active=1");
    expect(inventory.getByRole("link", { name: "Productos sin stock 3" }).getAttribute("href")).toBe("/products?stock=out&active=1");
    expect(inventory.getByRole("link", { name: "Productos con bajo stock 2" }).getAttribute("href")).toBe("/products?stock=low&active=1");
  });

  it("hides inventory when stock control is disabled", async () => {
    getStockEnabled.mockReturnValue(false);
    render(await DashboardPage({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByRole("region", { name: "Inventario" })).toBeNull();
  });
});
