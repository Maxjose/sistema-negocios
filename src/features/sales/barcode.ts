import type { PosProduct } from "@/features/catalog/types";

export function normalizeBarcode(value: string) {
  return value.trim().toUpperCase();
}

export function findProductByBarcode<T extends PosProduct>(products: T[], value: string) {
  const barcode = normalizeBarcode(value);
  if (!barcode) return undefined;

  return products.find(
    (product) => product.sku && normalizeBarcode(product.sku) === barcode,
  );
}

export function findSaleOptionByBarcode(products: PosProduct[], value: string) {
  const barcode = normalizeBarcode(value);
  if (!barcode) return undefined;
  for (const product of products) {
    if (!product.is_active) continue;
    if (product.sku && normalizeBarcode(product.sku) === barcode) return { product, presentation: undefined };
    const presentation = product.product_presentations?.find((option) =>
      option.barcode && normalizeBarcode(option.barcode) === barcode);
    if (presentation) return { product, presentation };
  }
}
