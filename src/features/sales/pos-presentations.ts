import type { PosProduct, ProductPresentation } from "@/features/catalog/types";
import type { CartDraft } from "./cart-drafts";

type DraftItem = CartDraft["items"][number];
export const maxBaseQuantity = 2_147_483_647;

export function cartLineKey(productId: string, presentationId?: string) {
  return presentationId ? `${productId}:${presentationId}` : productId;
}

export function stockUnits(item: DraftItem) {
  return item.quantity * (item.unitsPerPresentation ?? 1);
}

export function stockUsed(items: DraftItem[], productId: string, except?: string) {
  return items.reduce((sum, item) => item.id === productId && cartLineKey(item.id, item.presentationId) !== except
    ? sum + stockUnits(item) : sum, 0);
}

export function getDraftProduct(catalog: ReadonlyMap<string, PosProduct>, item: DraftItem) {
  const product = catalog.get(item.id);
  if (!product?.is_active || product.sale_unit !== item.saleUnit) return null;
  const presentation = item.presentationId
    ? product.product_presentations?.find((candidate) => candidate.id === item.presentationId)
    : undefined;
  if (item.presentationId && (!presentation || presentation.units_per_presentation !== item.unitsPerPresentation)) return null;
  return { product, presentation, quantity: item.quantity };
}

export function presentationLabel(presentation: Pick<ProductPresentation, "name" | "units_per_presentation">) {
  return `${presentation.name} × ${presentation.units_per_presentation}`;
}
