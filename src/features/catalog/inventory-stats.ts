import { fractionalMeasure } from "@/features/catalog/measurement";
import type { Product } from "@/features/catalog/types";
import { decimalUnits } from "@/lib/decimal";

type InventoryProduct = Pick<Product,
  "is_active" | "sale_unit" | "stock_quantity" | "low_stock_threshold" | "cost_price" | "sale_price"
>;

const measureScale = BigInt(1000);
const centsScale = BigInt(100_000);
const zero = BigInt(0);

function toMoney(amount: bigint) {
  const sign = amount < zero ? -1 : 1;
  const absolute = amount < zero ? -amount : amount;
  return sign * Number((absolute + centsScale / BigInt(2)) / centsScale) / 100 || 0;
}

export function computeInventoryStats(products: readonly InventoryProduct[], useStock: boolean) {
  let activeCount = 0;
  let availableCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let missingCostCount = 0;
  let pricedCount = 0;
  let catalogMarginSum = 0;
  let cost = zero;
  let sales = zero;

  for (const product of products) {
    if (!product.is_active) continue;
    activeCount++;

    if (!useStock) {
      const price = decimalUnits(product.sale_price, 4);
      if (price > zero) {
        const productCost = decimalUnits(product.cost_price, 4);
        catalogMarginSum += Number(price - productCost) / Number(price);
        pricedCount++;
      }
      continue;
    }

    const stock = product.stock_quantity;
    if (stock <= 0) {
      outOfStockCount++;
      continue;
    }
    if (stock <= product.low_stock_threshold) lowStockCount++;
    else availableCount++;

    const productCost = decimalUnits(product.cost_price, 4);
    if (productCost === zero) missingCostCount++;
    // Bring quantities in pieces, grams and milliliters to the same scale.
    const quantity = BigInt(stock) * (fractionalMeasure(product.sale_unit) ? BigInt(1) : measureScale);
    cost += productCost * quantity;
    sales += decimalUnits(product.sale_price, 4) * quantity;
  }

  const profit = sales - cost;
  return {
    activeCount,
    inactiveCount: products.length - activeCount,
    inventory: useStock ? {
      availableCount,
      lowStockCount,
      outOfStockCount,
      missingCostCount,
      cost: toMoney(cost),
      saleValue: toMoney(sales),
      profit: toMoney(profit),
      margin: sales > zero ? Number(profit) / Number(sales) : null,
    } : null,
    catalogMargin: pricedCount > 0 ? catalogMarginSum / pricedCount : null,
  };
}

export type InventoryStats = ReturnType<typeof computeInventoryStats>;
