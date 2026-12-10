import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, getDefaultNormalizer, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Product } from "@/features/catalog/types";
import type { CurrencyDisplayConfig } from "@/features/currency/types";
import { formatCurrencyAmount } from "@/features/currency/conversion";
import { formatMoney } from "@/lib/money";
import ProductsPage from "./page";

const { getProducts, isStockEnabled, ownerId } = vi.hoisted(() => ({
  getProducts: vi.fn(),
  isStockEnabled: vi.fn(),
  ownerId: vi.fn(),
}));

const storage = { getItem: vi.fn(), setItem: vi.fn() };
const normalizeText = getDefaultNormalizer();

const currencyConfig: CurrencyDisplayConfig = {
  baseCurrency: "USD",
  enabled: true,
  currencies: [{
    id: "ves", currency_code: "VES", is_enabled: true, rate_mode: "manual", manual_rate: 40,
    adjustment_percent: 0, rounding_increment: 1, display_order: 0, automatic_rate: null,
    automatic_source: null, automatic_effective_date: null, automatic_status: null, effective_rate: 40,
  }],
};

const baseProduct: Product = {
  id: "a", name: "Aceite disponible", sku: "A-1", description: null, image_path: null,
  cost_price: "5.0000", sale_price: "10.0000", stock_quantity: 2, low_stock_threshold: 1, is_active: true,
  supplier_id: "s1", sale_unit: "unit", pricing_mode: "fixed", markup_percent: null,
  categories: null, category_id: null, created_at: "2026-12-10T00:00:00Z",
};

vi.mock("@/lib/auth/session", () => ({ requireRole: async () => ({ id: ownerId() }) }));
vi.mock("@/features/catalog/data", () => ({
  getProducts,
  getCategories: async () => [],
  getBusinessFeatures: async () => ({ use_stock: isStockEnabled(), enable_suppliers: true }),
}));
vi.mock("@/features/currency/data", () => ({ getCurrencyDisplayConfig: async () => currencyConfig }));
vi.mock("@/features/pricing/data", () => ({ getPricingConfig: async () => ({}) }));
vi.mock("@/features/suppliers/data", () => ({ getSupplierOptions: async () => [{ id: "s1", name: "Proveedor A" }] }));
vi.mock("@/features/catalog/product-create-dialog", () => ({ ProductCreateDialog: () => null }));
vi.mock("@/features/catalog/product-import-form", () => ({ ProductImportForm: () => null }));

type Filters = Awaited<Parameters<typeof ProductsPage>[0]["searchParams"]>;
async function showProducts(filters: Filters = {}) {
  return render(await ProductsPage({ searchParams: Promise.resolve(filters) }));
}

beforeEach(() => {
  const preferences = new Map<string, string>();
  storage.getItem.mockImplementation((key: string) => preferences.get(key) ?? null);
  storage.setItem.mockImplementation((key: string, value: string) => preferences.set(key, value));
  vi.stubGlobal("localStorage", storage);
  ownerId.mockReturnValue("owner-a");
  isStockEnabled.mockReturnValue(true);
  getProducts.mockResolvedValue([
    baseProduct,
    { ...baseProduct, id: "b", name: "Aceite bajo", stock_quantity: 1, cost_price: "0.0000" },
    { ...baseProduct, id: "c", name: "Aceite agotado", stock_quantity: 0 },
    { ...baseProduct, id: "d", name: "Jabón", supplier_id: "s2" },
    { ...baseProduct, id: "e", name: "Aceite inactivo", stock_quantity: 1, is_active: false },
  ]);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Resumen de Productos", () => {
  it("renders the whole-catalog summary below filters and keeps query and supplier in its links", async () => {
    await showProducts({ q: "Aceite", supplier: "s1", stock: "low", active: "1" });

    const panel = screen.getByRole("region", { name: "Resumen del inventario" });
    const form = screen.getByRole("textbox", { name: "Buscar productos" }).closest("form");
    expect(form?.nextElementSibling).toBe(panel);
    expect(getProducts).toHaveBeenCalledWith({ all: true });
    expect(screen.getByText("Aceite bajo")).toBeInTheDocument();
    expect(screen.queryByText("Aceite agotado")).not.toBeInTheDocument();
    expect(screen.queryByText("Aceite inactivo")).not.toBeInTheDocument();

    const summary = within(panel);
    expect(summary.getByText(normalizeText(formatMoney(20)))).toBeVisible();
    expect(summary.getByText(normalizeText(formatCurrencyAmount(800, "VES")))).toBeVisible();
    expect(summary.getByText("Hay 1 producto con existencias y costo en cero.")).toBeVisible();
    expect(summary.getByRole("link", { name: "Stock bajo, 1" })).toHaveAttribute("aria-current", "true");
    expect(summary.getByRole("link", { name: "Stock bajo, 1" })).toHaveAttribute("href", "/products?q=Aceite&supplier=s1");
    expect(summary.getByRole("link", { name: "Productos agotados, 1" })).toHaveAttribute("href", "/products?q=Aceite&supplier=s1&stock=out&active=1");
    expect(summary.getByRole("link", { name: "Productos activos, 4" })).toHaveAttribute("href", "/products?q=Aceite&supplier=s1&active=1");
  });

  it("remembers the collapsed state on remount and keeps each user's preference separate", async () => {
    const first = await showProducts();
    const toggle = () => screen.getByRole("button", { name: /Resumen del inventario/ });

    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Stock bajo, 1" })).not.toBeInTheDocument();
    expect(toggle()).toHaveTextContent("1 con stock bajo · 1 sin stock");
    first.unmount();

    const second = await showProducts();
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    second.unmount();

    ownerId.mockReturnValue("owner-b");
    await showProducts();
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
  });

  it("allows toggling if storage is unavailable and hides inventory metrics when stock is disabled", async () => {
    storage.getItem.mockImplementation(() => { throw new Error("Storage blocked"); });
    storage.setItem.mockImplementation(() => { throw new Error("Storage blocked"); });
    isStockEnabled.mockReturnValue(false);
    await showProducts({ stock: "out" });

    const summary = within(screen.getByRole("region", { name: "Resumen del catálogo" }));
    expect(summary.getByRole("link", { name: "Productos activos, 4" })).toHaveAttribute("href", "/products?active=1");
    expect(summary.getByText("Productos inactivos")).toBeVisible();
    expect(summary.getByText("Margen promedio de catálogo")).toBeVisible();
    expect(summary.queryByText("Costo total del inventario")).not.toBeInTheDocument();
    expect(screen.getByText("Aceite disponible")).toBeVisible();

    const toggle = summary.getByRole("button");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});
