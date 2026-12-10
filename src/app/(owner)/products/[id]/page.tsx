import { formatQuantity } from "@/features/catalog/measurement";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Package } from "lucide-react";
import { notFound } from "next/navigation";
import { getBusinessFeatures, getCategories, getInventoryAdjustments, getProduct, getProductDeleteEligibility } from "@/features/catalog/data";
import { ProductDeleteCard } from "@/features/catalog/product-delete-card";
import { ProductForm } from "@/features/catalog/product-form";
import { ProductPresentations, RestockPresentationForm } from "@/features/catalog/product-presentations";
import { ProductImageForm } from "@/features/catalog/product-image-form";
import { StockAdjustmentForm } from "@/features/catalog/stock-adjustment-form";
import { createClient } from "@/lib/supabase/server";
import { getSupplierOptions } from "@/features/suppliers/data";
import { getPricingConfig } from "@/features/pricing/data";

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [product, categories, features, pricingConfig] = await Promise.all([getProduct(id), getCategories(), getBusinessFeatures(), getPricingConfig()]);
  const suppliers = features.enable_suppliers ? await getSupplierOptions() : undefined;
  if (!product) notFound();
  const presentations = [...(product.product_presentations ?? [])].sort((a, b) =>
    a.units_per_presentation - b.units_per_presentation || a.name.localeCompare(b.name));
  const largestPresentation = presentations.at(-1);
  const [adjustments, deleteEligible] = await Promise.all([
    features.use_stock && features.enable_stock_adjustments ? getInventoryAdjustments(id) : [],
    getProductDeleteEligibility(product.id),
  ]);
  let imageUrl: string | null = null;
  if (product.image_path) {
    const supabase = await createClient();
    const { data } = await supabase.storage.from("business-assets").createSignedUrl(product.image_path, 3600);
    imageUrl = data?.signedUrl ?? null;
  }
  return <div className="mx-auto max-w-4xl">
    <Link className="inline-flex items-center gap-2 text-sm font-semibold text-brand" href="/products"><ArrowLeft className="size-4" /> Volver a productos</Link>
    <div className="mt-5 flex items-center gap-4"><div className="grid size-16 place-items-center overflow-hidden rounded-2xl bg-accent text-brand">{imageUrl ? <Image alt={product.name} className="size-full object-cover" height={64} src={imageUrl} unoptimized width={64} /> : <Package className="size-7" />}</div><div><h2 className="text-2xl font-bold">{product.name}</h2>{features.use_stock && <p className="text-sm text-muted">{formatQuantity(product.stock_quantity, product.sale_unit)} disponibles
      {largestPresentation && <span className="block text-xs">Equivale a {Math.floor(product.stock_quantity / largestPresentation.units_per_presentation)} × {largestPresentation.name} y {product.stock_quantity % largestPresentation.units_per_presentation} unid.</span>}
    </p>}</div></div>
    <div className="mt-7 grid gap-6 lg:grid-cols-[1fr_17rem]">
      <section className="rounded-2xl border bg-surface p-5 sm:p-7"><ProductForm pricingConfig={pricingConfig} categories={categories} enableBarcodeScanner={features.enable_barcode_scanner} suppliers={suppliers} product={product} useStock={features.use_stock} useStockAdjustments={features.enable_stock_adjustments} /></section>
      <div className="grid h-fit gap-6"><aside className="rounded-2xl border bg-surface p-5"><h3 className="font-bold">Fotografía</h3><p className="mb-4 mt-2 text-xs text-muted">Imagen visible en el catálogo de venta.</p><ProductImageForm productId={product.id} /></aside>{features.use_stock && features.enable_stock_adjustments && <aside className="rounded-2xl border bg-surface p-5"><h3 className="mb-4 font-bold">Ajustar existencia</h3><StockAdjustmentForm current={product.stock_quantity} productId={product.id} saleUnit={product.sale_unit} /></aside>}{features.use_stock && presentations.length > 0 && <aside className="rounded-2xl border bg-surface p-5"><h3 className="mb-4 font-bold">Reponer por empaque</h3><RestockPresentationForm presentations={presentations} productId={product.id} /></aside>}<ProductDeleteCard eligible={deleteEligible} productId={product.id} productName={product.name} /></div>
    </div>
    {product.sale_unit === "unit" && <ProductPresentations presentations={presentations} productId={product.id} />}
    {adjustments.length > 0 && <section className="mt-6 overflow-hidden rounded-2xl border bg-surface"><div className="border-b px-5 py-4"><h3 className="font-bold">Historial de ajustes</h3></div><div className="divide-y">{adjustments.map((item) => <div className="flex flex-wrap justify-between gap-3 px-5 py-4" key={item.id}><div><p className="font-semibold">{item.reason}</p><p className="text-xs text-muted">{new Intl.DateTimeFormat("es-VE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}</p></div><p className="font-bold">{formatQuantity(item.previous_quantity, product.sale_unit)} → {formatQuantity(item.new_quantity, product.sale_unit)} <span className={item.difference >= 0 ? "text-emerald-600" : "text-red-600"}>({item.difference >= 0 ? "+" : ""}{formatQuantity(item.difference, product.sale_unit)})</span></p></div>)}</div></section>}
  </div>;
}
