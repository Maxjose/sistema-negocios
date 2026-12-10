"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  createProduct,
  updateProduct,
  type CatalogState,
} from "@/features/catalog/actions";
import type { Category, Product } from "@/features/catalog/types";
import { displayQuantity, fractionalMeasure, type SaleUnit } from "@/features/catalog/measurement";
import { BarcodeScanner } from "@/features/sales/barcode-scanner";
import { ProductPricingFields } from "@/features/pricing/product-pricing-fields";
import type { SupplierOption } from "@/features/suppliers/types";
import type { PricingConfig } from "@/features/pricing/types";

const initialState: CatalogState = {};

export function ProductForm({ categories, enableBarcodeScanner = false, onSuccess, product, pricingConfig, stayOnList = false, suppliers, useStock, useStockAdjustments = false }: { categories: Category[]; enableBarcodeScanner?: boolean; onSuccess?: () => void; product?: Product; pricingConfig: PricingConfig; stayOnList?: boolean; suppliers?: SupplierOption[]; useStock: boolean; useStockAdjustments?: boolean }) {
  const [saleUnit, setSaleUnit] = useState<SaleUnit>(product?.sale_unit ?? "unit");
  const measure = fractionalMeasure(saleUnit);
  const [sku, setSku] = useState(product?.sku ?? "");
  const formAction = product ? updateProduct.bind(null, product.id) : createProduct;
  const [state, action, pending] = useActionState(async (previous: CatalogState, formData: FormData) => {
    const result = await formAction(previous, formData);
    if (result.success) onSuccess?.();
    return result;
  }, initialState);
  return (
    <form action={action} className="space-y-6">
      {product?.updated_at && <input name="updated_at" type="hidden" value={product.updated_at} />}
      {stayOnList && <input name="stay_on_list" type="hidden" value="true" />}
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="sm:col-span-2"><span className="text-sm font-semibold">Nombre</span><input className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" defaultValue={product?.name} name="name" required /></label>
        <div className="min-w-0">
          <label className="text-sm font-semibold" htmlFor="product-sku">{enableBarcodeScanner ? "Código de barras / SKU" : "SKU opcional"}</label>
          <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <input autoComplete="off" className="h-11 min-w-0 w-full rounded-xl border bg-surface px-3" id="product-sku" inputMode="text" maxLength={80} name="sku" onChange={(event) => setSku(event.target.value)} placeholder={enableBarcodeScanner ? "Escanea o escribe el código" : undefined} value={sku} />
            {enableBarcodeScanner && (
              <BarcodeScanner
                buttonLabel="Escanear"
                closeAfterScan
                dialogDescription="El código reconocido se colocará automáticamente en el campo del producto."
                dialogTitle="Escanea el código del producto"
                onScan={setSku}
                showButtonLabel
              />
            )}
          </div>
        </div>
        <label><span className="text-sm font-semibold">Categoría</span><select className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" defaultValue={product?.category_id ?? ""} name="category_id"><option value="">Sin categoría</option>{categories.filter((item) => item.is_active || item.id === product?.category_id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {suppliers && (
          <label>
            <span className="text-sm font-semibold">Proveedor principal</span>
            <select className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" defaultValue={product?.supplier_id ?? ""} name="supplier_id">
              <option value="">Sin proveedor</option>
              {suppliers.filter((supplier) => supplier.is_active || supplier.id === product?.supplier_id).map((supplier) => (
                <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.is_active ? "" : " (inactivo)"}</option>
              ))}
            </select>
          </label>
        )}
        <label className="sm:col-span-2"><span className="text-sm font-semibold">Tipo de venta</span><select className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" disabled={Boolean(product)} onChange={(event) => setSaleUnit(event.target.value as SaleUnit)} value={saleUnit}><option value="unit">Por unidad</option><option value="weight">Por peso (precio por kilo)</option><option value="liter">Por litro (precio por litro)</option></select><input name="sale_unit" type="hidden" value={saleUnit} /><p className="mt-2 text-xs text-muted">{product ? "El tipo de venta se conserva para proteger las existencias y ventas anteriores." : saleUnit === "weight" ? "Introduce precios y existencias por kilogramo. Al vender puedes indicar gramos o kilos." : saleUnit === "liter" ? "Introduce precios y existencias por litro. Al vender puedes indicar mililitros o litros." : "Cada cantidad representa una unidad del producto."}</p></label>
        <ProductPricingFields saleUnit={saleUnit} config={pricingConfig} product={product} />
        {useStock ? <>{product && useStockAdjustments ? <input name="stock_quantity" type="hidden" value={displayQuantity(product.stock_quantity, saleUnit)} /> : <label><span className="text-sm font-semibold">Existencia actual{measure ? ` (${measure.large})` : ""}</span><input className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" defaultValue={displayQuantity(product?.stock_quantity ?? 0, saleUnit)} key={saleUnit} min="0" name="stock_quantity" step={measure ? "0.001" : "1"} type="number" required /></label>}
        <label><span className="text-sm font-semibold">Alerta de existencia baja{measure ? ` (${measure.large})` : ""}</span><input className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" defaultValue={displayQuantity(product?.low_stock_threshold ?? 0, saleUnit)} key={saleUnit} min="0" name="low_stock_threshold" step={measure ? "0.001" : "1"} type="number" required /></label></> : <><input name="stock_quantity" type="hidden" value={displayQuantity(product?.stock_quantity ?? 0, saleUnit)} /><input name="low_stock_threshold" type="hidden" value={displayQuantity(product?.low_stock_threshold ?? 0, saleUnit)} /></>}
        <label><span className="text-sm font-semibold">Estado</span><select className="mt-2 h-11 w-full rounded-xl border bg-surface px-3" defaultValue={String(product?.is_active ?? true)} name="is_active"><option value="true">Activo</option><option value="false">Inactivo</option></select></label>
        <label className="sm:col-span-2"><span className="text-sm font-semibold">Descripción</span><textarea className="mt-2 min-h-24 w-full rounded-xl border bg-surface p-3" defaultValue={product?.description ?? ""} name="description" /></label>
      </div>
      {state.error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</p>}
      {state.success && <p className="rounded-xl bg-accent px-4 py-3 text-sm text-brand-strong">{state.success}</p>}
      <div className="flex justify-end"><Button disabled={pending} type="submit">{pending ? "Guardando..." : product ? "Guardar cambios" : "Crear producto"}</Button></div>
    </form>
  );
}
