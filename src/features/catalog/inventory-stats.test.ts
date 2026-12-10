import { describe, expect, it } from "vitest";
import { computeInventoryStats } from "./inventory-stats";

type Product = Parameters<typeof computeInventoryStats>[0][number];

const product = (overrides: Partial<Product> = {}): Product => ({
  is_active: true,
  sale_unit: "unit",
  stock_quantity: 2,
  low_stock_threshold: 1,
  cost_price: "1.2345",
  sale_price: "2.3456",
  ...overrides,
});

describe("inventory statistics", () => {
  it("values stock in units, grams and milliliters and classifies only active products", () => {
    const stats = computeInventoryStats([
      product(),
      product({ sale_unit: "weight", stock_quantity: 1500, low_stock_threshold: 1500, cost_price: "2.0033", sale_price: "3.3333" }),
      product({ sale_unit: "liter", stock_quantity: 250, low_stock_threshold: 200, cost_price: "4.0200", sale_price: "6.8200" }),
      product({ stock_quantity: 0, cost_price: "0" }),
      product({ stock_quantity: 1, cost_price: 0, sale_price: 1.25 }),
      product({ is_active: false, stock_quantity: 1000 }),
    ], true);

    expect(stats.activeCount).toBe(5);
    expect(stats.inactiveCount).toBe(1);
    expect(stats.inventory).toMatchObject({
      cost: 6.48, saleValue: 12.65, profit: 6.17,
      availableCount: 2, lowStockCount: 2, outOfStockCount: 1, missingCostCount: 1,
    });
    expect(stats.inventory?.margin).toBeCloseTo(6.1672 / 12.64615);
  });

  it("rounds once after summing the entire catalog, including negative profit", () => {
    const stats = computeInventoryStats([
      product({ stock_quantity: 1, cost_price: "0.0040", sale_price: "0.0015" }),
      product({ stock_quantity: 1, cost_price: "0.0040", sale_price: "0.0015" }),
    ], true);

    expect(stats.inventory).toMatchObject({ cost: 0.01, saleValue: 0, profit: -0.01 });
  });

  it("handles empty inventory and uses only priced active products for the no-stock margin", () => {
    expect(computeInventoryStats([], true).inventory).toMatchObject({
      cost: 0, saleValue: 0, profit: 0, margin: null, outOfStockCount: 0,
    });

    expect(computeInventoryStats([
      product({ cost_price: "5.0000", sale_price: "10.0000" }),
      product({ cost_price: "4.0000", sale_price: "5.0000" }),
      product({ sale_price: "0.0000" }),
      product({ is_active: false }),
    ], false)).toEqual({ activeCount: 3, inactiveCount: 1, inventory: null, catalogMargin: 0.35 });
  });
});
