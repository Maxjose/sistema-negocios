import { displayQuantity, formatProductCost, formatQuantity, unitPriceSuffix } from "@/features/catalog/measurement";
import Link from "next/link";
import { PackageOpen } from "lucide-react";
import { CsvDownloadButton } from "@/components/ui/csv-download-button";
import { getBusinessFeatures, getCategories, getProducts } from "@/features/catalog/data";
import { computeInventoryStats } from "@/features/catalog/inventory-stats";
import { InventoryStatsCards } from "@/features/catalog/inventory-stats-cards";
import { ProductImportForm } from "@/features/catalog/product-import-form";
import { ProductCreateDialog } from "@/features/catalog/product-create-dialog";
import { ProductsStatsPanel } from "@/features/catalog/products-stats-panel";
import { requireRole } from "@/lib/auth/session";
import { formatMoney, formatUnitPrice } from "@/lib/money";
import { getCurrencyDisplayConfig } from "@/features/currency/data";
import { getPricingConfig } from "@/features/pricing/data";
import { getSupplierOptions } from "@/features/suppliers/data";
import { CurrencyEquivalents } from "@/features/currency/currency-equivalents";

const csvSaleUnit = { unit: "unidad", weight: "peso", liter: "litro" };

function stockLabel(stock: number, threshold: number) {
  if (stock === 0) return { text: "Agotado", className: "bg-red-50 text-red-700" };
  if (stock <= threshold) return { text: "Existencia baja", className: "bg-amber-50 text-amber-700" };
  return { text: "Disponible", className: "bg-accent text-brand-strong" };
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string; stock?: string; active?: string; supplier?: string }> }) {
  const filters = await searchParams;
  const activeOnly = filters.active === "1";
  const query = filters.q?.trim().toLowerCase() ?? "";
  const [profile, allProducts, features, categories, currencyConfig, pricingConfig] = await Promise.all([
    requireRole("owner"),
    getProducts({ all: true }),
    getBusinessFeatures(),
    getCategories(),
    getCurrencyDisplayConfig(),
    getPricingConfig(),
  ]);
  const suppliers = features.enable_suppliers ? await getSupplierOptions() : undefined;
  const supplierId = suppliers?.some((supplier) => supplier.id === filters.supplier) ? filters.supplier : undefined;
  const stockFilter = features.use_stock ? filters.stock : undefined;
  const stats = computeInventoryStats(allProducts, features.use_stock);
  const { inventory } = stats;
  const compactSummary = inventory
    ? `Costo ${formatMoney(inventory.cost, currencyConfig.baseCurrency)} · ${inventory.lowStockCount} con stock bajo · ${inventory.outOfStockCount} sin stock`
    : `${stats.activeCount} activos · ${stats.inactiveCount} inactivos`;

  function quickFilter(stock?: "low" | "out") {
    const selected = activeOnly && (stock ? stockFilter === stock : !stockFilter);
    const params = new URLSearchParams();
    if (filters.q?.trim()) params.set("q", filters.q.trim());
    if (supplierId) params.set("supplier", supplierId);
    if (!selected) {
      if (stock) params.set("stock", stock);
      params.set("active", "1");
    }
    return { href: params.size ? `/products?${params}` : "/products", selected };
  }

  const products = allProducts.filter((product) => {
    const matchesQuery = !query || product.name.toLowerCase().includes(query) || product.sku?.toLowerCase().includes(query);
    const matchesStock = !stockFilter ||
      (stockFilter === "available" && product.stock_quantity > product.low_stock_threshold) ||
      (stockFilter === "low" && product.stock_quantity > 0 && product.stock_quantity <= product.low_stock_threshold) ||
      (stockFilter === "out" && product.stock_quantity === 0);
    return matchesQuery && matchesStock && (!activeOnly || product.is_active) && (!supplierId || product.supplier_id === supplierId);
  });
  const exportRows = allProducts.map((product) => [
    product.name, product.sku, product.categories?.name ?? "", product.description,
    formatProductCost(product.cost_price), formatProductCost(product.sale_price), displayQuantity(product.stock_quantity, product.sale_unit),
    displayQuantity(product.low_stock_threshold, product.sale_unit), csvSaleUnit[product.sale_unit], product.is_active ? "sí" : "no",
  ]);

  return (
    <div>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm text-muted">{features.use_stock ? "Catálogo e inventario actual" : "Catálogo de productos"}</p><h2 className="mt-1 text-2xl font-bold">Productos</h2></div>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
          <CsvDownloadButton filename="productos.csv" headers={["nombre", "sku", "categoria", "descripcion", "precio_costo", "precio_venta", "existencia", "minimo", "tipo_venta", "activo"]} label="Exportar" rows={exportRows} />
          <ProductImportForm />
          <CsvDownloadButton filename="plantilla-productos.csv" headers={["nombre", "sku", "categoria", "descripcion", "precio_costo", "precio_venta", "existencia", "minimo", "tipo_venta"]} label="Plantilla" rows={[["Producto ejemplo", "SKU-001", "", "", 10, 15, 20, 5, "unidad"], ["Queso ejemplo", "QUESO-001", "", "", 6, 10, 5.5, 1, "peso"], ["Jugo ejemplo", "JUGO-001", "", "", 1.1234, 2.3456, 3.5, 0.5, "litro"]]} />
          <ProductCreateDialog pricingConfig={pricingConfig} categories={categories} enableBarcodeScanner={features.enable_barcode_scanner} suppliers={suppliers} useStock={features.use_stock} />
        </div>
      </div>
      <form className={`mt-6 grid gap-3 rounded-2xl border bg-surface p-4 ${suppliers && features.use_stock ? "lg:grid-cols-[1fr_12rem_12rem_auto]" : suppliers || features.use_stock ? "sm:grid-cols-[1fr_12rem_auto]" : "sm:grid-cols-[1fr_auto]"}`}>
        {activeOnly && <input name="active" type="hidden" value="1" />}
        <input aria-label="Buscar productos" className="h-11 rounded-xl border px-3" defaultValue={filters.q} name="q" placeholder="Buscar por nombre, SKU o código" />
        {features.use_stock && <select aria-label="Filtrar por existencia" className="h-11 rounded-xl border px-3" defaultValue={stockFilter ?? ""} key={stockFilter ?? ""} name="stock"><option value="">Todo el inventario</option><option value="available">Disponibles</option><option value="low">Stock bajo</option><option value="out">Agotados</option></select>}
        {suppliers && (
          <select aria-label="Filtrar por proveedor" className="h-11 min-w-0 rounded-xl border bg-surface px-3" name="supplier" defaultValue={supplierId ?? ""}>
            <option value="">Todos los proveedores</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        )}
        <button className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white" type="submit">Filtrar</button>
      </form>
      <ProductsStatsPanel
        key={profile.id}
        scope={profile.id}
        subtitle={inventory ? "Todo el catálogo activo" : "Todo el catálogo"}
        summary={compactSummary}
        title={inventory ? "Resumen del inventario" : "Resumen del catálogo"}
      >
        <InventoryStatsCards
          currencyConfig={currencyConfig}
          links={{ active: quickFilter(), low: quickFilter("low"), out: quickFilter("out") }}
          stats={stats}
        />
      </ProductsStatsPanel>
      {activeOnly && (
        <p className="mt-3 text-sm text-muted">
          Solo productos activos. <Link className="font-semibold text-brand" href="/products">Ver todo el catálogo</Link>
        </p>
      )}
      {products.length === 0 ? (
        <section className="mt-7 rounded-2xl border border-dashed bg-surface p-12 text-center">
          <PackageOpen aria-hidden="true" className="mx-auto size-8 text-muted" />
          {allProducts.length ? (
            <><h3 className="mt-4 font-bold">No hay productos con estos filtros</h3><Link className="mt-2 inline-block text-sm font-semibold text-brand" href="/products">Limpiar filtros</Link></>
          ) : (
            <><h3 className="mt-4 font-bold">Aún no hay productos</h3><p className="mt-2 text-sm text-muted">Agrega el primero o importa un archivo CSV.</p></>
          )}
        </section>
      ) : (
        <div className="mt-7 overflow-hidden rounded-2xl border bg-surface"><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-background text-xs uppercase tracking-wide text-muted"><tr><th className="px-5 py-3">Producto</th><th className="px-5 py-3">Categoría</th><th className="px-5 py-3">Venta</th>{features.use_stock && <><th className="px-5 py-3">Existencia</th><th className="px-5 py-3">Disponibilidad</th></>}<th className="px-5 py-3 text-right">Acción</th></tr></thead><tbody className="divide-y">{products.map((product) => { const stock = stockLabel(product.stock_quantity, product.low_stock_threshold); return <tr key={product.id}><td className="px-5 py-4"><p className="font-semibold">{product.name}</p><p className="text-xs text-muted">{product.sku || "Sin SKU"}</p></td><td className="px-5 py-4">{product.categories?.name ?? "Sin categoría"}</td><td className="px-5 py-4"><span className="font-semibold">{formatUnitPrice(product.sale_price, currencyConfig.baseCurrency)}{unitPriceSuffix(product.sale_unit)}</span><CurrencyEquivalents amount={product.sale_price} className="mt-1" config={currencyConfig} /></td>{features.use_stock && <><td className="px-5 py-4 font-semibold">{formatQuantity(product.stock_quantity, product.sale_unit)}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${stock.className}`}>{stock.text}</span></td></>}<td className="px-5 py-4 text-right"><Link className="font-semibold text-brand" href={`/products/${product.id}`}>Gestionar</Link></td></tr>; })}</tbody></table></div></div>
      )}
    </div>
  );
}
