"use client";

import { startTransition, useActionState, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronDown, ChevronUp, Grid2X2, List, Minus, Package, Plus, ShoppingCart, Trash2 } from "lucide-react";

import { formatQuantity, fractionalMeasure, lineAmount, unitPriceSuffix } from "@/features/catalog/measurement";
import { PresentationDialog } from "@/features/sales/presentation-dialog";
import { cartLineKey, getDraftProduct, maxBaseQuantity, presentationLabel, stockUsed } from "./pos-presentations";
import { MeasureDialog } from "@/features/sales/measure-dialog";
import { Button } from "@/components/ui/button";
import type {
  BusinessFeatures,
  PaymentMethod,
  PosProduct,
  ProductPresentation,
} from "@/features/catalog/types";
import { confirmSale, type SaleState } from "@/features/sales/actions";
import { formatMoney, formatUnitPrice } from "@/lib/money";
import type { SaleCustomer } from "@/features/customers/types";
import type { CurrencyDisplayConfig } from "@/features/currency/types";
import { CurrencyEquivalents } from "@/features/currency/currency-equivalents";
import { activeConversionRates, convertLineAmount, convertSaleEquivalent, formatCurrencyAmount } from "@/features/currency/conversion";
import { formatCashAmount, resolveCashPayment } from "@/features/sales/cash-change";
import { cn } from "@/lib/utils";
import { BarcodeScanner, type BarcodeFeedback } from "@/features/sales/barcode-scanner";
import { findSaleOptionByBarcode } from "@/features/sales/barcode";
import { playBarcodeSuccessSound, prepareBarcodeSuccessSound } from "@/features/sales/barcode-sound";

import { cartSlots, createCartStore, emptyPayment, type CartDraft, type CartSlot } from "./cart-drafts";

type Payment = CartDraft["payments"][number];
type CheckoutState = { error?: string; slot?: CartSlot; demoComplete?: boolean; resume?: CartSlot };
const toCents = (amount: number) => Math.round(amount * 100);
const initialState: CheckoutState = {};

export function PosForm({
  products,
  methods,
  features,
  customers,
  currencyConfig,
  confirmAction = confirmSale,
  draftScope,
  initialSlot,
  demo = false,
}: {
  products: PosProduct[];
  methods: PaymentMethod[];
  features: BusinessFeatures;
  customers: SaleCustomer[];
  currencyConfig: CurrencyDisplayConfig;
  confirmAction?: (state: SaleState, formData: FormData) => Promise<SaleState>;
  draftScope?: string;
  initialSlot?: CartSlot;
  demo?: boolean;
}) {
  const router = useRouter();
  const [store] = useState(() => createCartStore(draftScope, initialSlot));
  const { active, drafts } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const draft = drafts[active];
  const { payments, customerId: selectedCustomerId } = draft;
  const discount = features.allow_discounts ? draft.discount : 0;
  const saleType = features.enable_credits ? draft.saleType : "cash";
  const [presentationProductId, setPresentationProductId] = useState<string>();
  const [measuredProduct, setMeasuredProduct] = useState<PosProduct | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const categoriesRef = useRef<HTMLDivElement>(null);
  const [showClearDialog, setShowClearDialog] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [catalogView, setCatalogView] = useState<"grid" | "list">("grid");
  const [barcodeFeedback, setBarcodeFeedback] = useState<BarcodeFeedback | null>(null);
  const [openExtras, setOpenExtras] = useState<Record<CartSlot, { discount?: boolean; note?: boolean }>>({ 0: {}, 1: {} });
  const checkoutLock = useRef(false);
  const [state, action, pending] = useActionState(async (_previous: CheckoutState, form: FormData): Promise<CheckoutState> => {
    const slot = form.get("cart_slot") === "1" ? 1 : 0;
    if (checkoutLock.current || store.getSnapshot().active !== slot) return initialState;
    checkoutLock.current = true;
    try {
      const result = await confirmAction({}, form);
      if (!result.saleId) {
        if (result.refreshCatalog) router.refresh();
        return { error: result.error ?? "No se pudo confirmar la venta.", slot };
      }
      const other = slot === 0 ? 1 : 0;
      const resume = store.getSnapshot().drafts[other].items.length ? other : undefined;
      store.clear(slot, resume ?? slot);
      setOpenExtras((current) => ({ ...current, [slot]: {} }));
      if (demo) {
        setMobileCartOpen(false);
        return { demoComplete: true, slot, resume };
      }
      router.push(`/sales/${encodeURIComponent(result.saleId)}${resume === undefined ? "" : `?continuar=${resume + 1}`}`);
      return initialState;
    } finally {
      checkoutLock.current = false;
    }
  }, initialState);

  const catalog = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const presentationProduct = presentationProductId ? catalog.get(presentationProductId) : undefined;
  const resolved = draft.items.map((item) => ({ item, line: getDraftProduct(catalog, item) }));
  const cart = resolved.flatMap(({ line }) => line ? [line] : []);
  const unavailable = resolved.flatMap(({ item, line }) => line ? [] : [item]);
  const reserved = new Map<string, number>();
  for (const { product, quantity, presentation } of cart) {
    reserved.set(product.id, (reserved.get(product.id) ?? 0) + quantity * (presentation?.units_per_presentation ?? 1));
  }
  const exceedsStock = features.use_stock && cart.some(({ product }) => (reserved.get(product.id) ?? 0) > product.stock_quantity);
  const search = query.trim().toLowerCase();
  const visible = products.filter((product) =>
    product.is_active &&
    (!features.use_stock || product.stock_quantity > 0) &&
    (!category || product.categories?.name === category) &&
    (!search || product.name.toLowerCase().includes(search) || product.sku?.toLowerCase().includes(search) ||
      product.product_presentations?.some((option) => option.name.toLowerCase().includes(search) || option.barcode?.toLowerCase().includes(search))),
  );
  const lines = cart.map(({ product, quantity, presentation }) => {
    const unitPrice = presentation?.sale_price ?? product.sale_price;
    return { product, presentation, unitPrice, quantity, saleUnit: product.sale_unit, subtotal: lineAmount(unitPrice, quantity, product.sale_unit) };
  });
  const subtotal = Math.round(lines.reduce((sum, line) => sum + line.subtotal, 0) * 100) / 100;
  const total = Math.round(Math.max(0, subtotal - Math.max(0, discount)) * 100) / 100;
  const rates = activeConversionRates(currencyConfig);
  const equivalents = rates.map((rate) => ({
    currency: rate.currency,
    amount: convertSaleEquivalent({ lines, total, discount: Math.max(0, discount) }, rate, rate.currency === "VES" ? "item_ceil" : "total_nearest"),
  }));
  const activeMethods = methods.filter((method) => method.is_active);
  const methodById = new Map(activeMethods.map((method) => [method.id, method]));
  const cashIndices = payments.flatMap((payment, index) =>
    methodById.get(payment.payment_method_id)?.is_cash ? [index] : [],
  );
  const secondaryCashIndices = cashIndices.filter((index) => {
    const methodCurrency = methodById.get(payments[index].payment_method_id)?.cash_currency;
    return Boolean(methodCurrency && methodCurrency !== currencyConfig.baseCurrency);
  });
  const autoCashIndex =
    cashIndices.length === 0
      ? -1
      : secondaryCashIndices.length > 0
        ? secondaryCashIndices[secondaryCashIndices.length - 1]
        : cashIndices[cashIndices.length - 1];
  const nonAutoCents = payments.reduce(
    (sum, payment, index) => sum + (index === autoCashIndex ? 0 : toCents(payment.amount)),
    0,
  );
  const paymentDetails = payments.map((payment, index) => {
    const method = methodById.get(payment.payment_method_id);
    const isCash = Boolean(method?.is_cash);
    const autoAmount = payments.length === 1 || index === autoCashIndex;
    const netCents =
      payments.length === 1
        ? toCents(total)
        : autoAmount
          ? Math.max(0, toCents(total) - nonAutoCents)
          : toCents(payment.amount);
    const cash = isCash
      ? resolveCashPayment({
          baseCurrency: currencyConfig.baseCurrency,
          methodCurrency: method?.cash_currency,
          netCents,
          isSinglePayment: payments.length === 1,
          rates,
          saleEquivalents: equivalents,
          rawReceived: payment.cash_received,
        })
      : null;
    return { method, isCash, autoAmount, netCents, cash };
  });
  const unassignedCents = toCents(total) - paymentDetails.reduce((sum, payment) => sum + payment.netCents, 0);
  const invalidPayments = payments.some((_, index) => {
    const { method, netCents, cash } = paymentDetails[index];
    return !method || netCents <= 0 || netCents >= 100_000_000_000_000 || (cash !== null && !cash.valid);
  });
  const money = (amount: number) => formatMoney(amount, currencyConfig.baseCurrency);
  const discountOpen = features.allow_discounts && Boolean(openExtras[active].discount || discount > 0);
  const noteOpen = features.allow_sale_notes && Boolean(openExtras[active].note || draft.note.trim().length > 0);

  function setExtraOpen(field: "discount" | "note", isOpen: boolean) {
    setOpenExtras((current) => ({
      ...current,
      [active]: { ...current[active], [field]: isOpen },
    }));
  }
  function formatMethodOption(method: PaymentMethod) {
    if (!method.is_cash || !method.cash_currency || method.cash_currency === currencyConfig.baseCurrency) {
      return method.name;
    }
    if (
      method.name.toUpperCase().includes(method.cash_currency) ||
      (method.cash_currency === "VES" && /\bbs\b/i.test(method.name))
    ) {
      return method.name;
    }
    return `${method.name} (${method.cash_currency})`;
  }

  function updatePayment(index: number, fields: Partial<Payment>) {
    setPayments((current) => current.map((payment, position) => position === index ? { ...payment, ...fields } : payment));
  }
  function updateDraft(fields: Partial<CartDraft>) {
    store.update((current) => ({ ...current, ...fields }));
  }
  function setPayments(change: (current: Payment[]) => Payment[]) {
    store.update((current) => ({ ...current, payments: change(current.payments) }));
  }
  function selectCart(slot: CartSlot) {
    if (checkoutLock.current || active === slot) return;
    setMeasuredProduct(null);
    setPresentationProductId(undefined);
    setShowClearDialog(false);
    setBarcodeFeedback(null);
    store.select(slot);
  }
  const categories = [...new Set(products.map((product) => product.categories?.name).filter(Boolean))] as string[];
  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId && customer.is_active);
  const showCustomer = saleType === "credit" || features.enable_customers;
  const missingCustomer = showCustomer && Boolean(selectedCustomerId) && !selectedCustomer;
  const resumeDemo = state.resume;
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key === "/" && document.activeElement?.tagName !== "INPUT") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);
  useEffect(() => {
    const row = categoriesRef.current;
    if (!row) return;

    const scrollCategories = (event: WheelEvent) => {
      if (!event.cancelable || event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const maxScroll = row.scrollWidth - row.clientWidth;
      if (maxScroll <= 0) return;

      let distance = event.deltaY;
      if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) distance *= 16;
      if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) distance *= row.clientWidth;

      const next = Math.max(0, Math.min(maxScroll, row.scrollLeft + distance));
      if (next === row.scrollLeft) return;
      event.preventDefault();
      row.scrollLeft = next;
    };

    row.addEventListener("wheel", scrollCategories, { passive: false });
    return () => row.removeEventListener("wheel", scrollCategories);
  }, []);
  const setQuantity = useCallback((product: PosProduct, quantity: number, presentation?: ProductPresentation) => {
    const factor = presentation?.units_per_presentation ?? 1;
    if (checkoutLock.current || !Number.isSafeInteger(quantity) || quantity * factor > maxBaseQuantity) return false;
    const key = cartLineKey(product.id, presentation?.id);
    const matches = (item: CartDraft["items"][number]) => cartLineKey(item.id, item.presentationId) === key;
    const { active, drafts } = store.getSnapshot();
    const currentItems = drafts[active].items;
    const existing = currentItems.find(matches);
    if (quantity > 0 && existing && existing.unitsPerPresentation !== presentation?.units_per_presentation) return false;
    if (features.use_stock && stockUsed(currentItems, product.id, key) + quantity * factor > product.stock_quantity &&
      quantity > 0 && (!existing || quantity >= existing.quantity)) return false;
    if (!existing && currentItems.length >= 100) return false;
    const updated = {
      id: product.id, name: presentation ? `${product.name} (${presentationLabel(presentation)})` : product.name,
      saleUnit: product.sale_unit, quantity, presentationId: presentation?.id,
      unitsPerPresentation: presentation?.units_per_presentation,
    };
    store.update((value) => ({
      ...value,
      items: quantity <= 0 ? value.items.filter((item) => !matches(item))
        : existing ? value.items.map((item) => matches(item) ? updated : item)
          : [...value.items, updated],
    }));
    return true;
  }, [features.use_stock, store]);
  const addQuantity = useCallback((product: PosProduct, quantity: number, presentation?: ProductPresentation) => {
    const { active, drafts } = store.getSnapshot();
    const current = drafts[active].items.find((item) => item.id === product.id && item.presentationId === presentation?.id);
    return setQuantity(product, (current?.quantity ?? 0) + quantity, presentation);
  }, [setQuantity, store]);
  const addProductByBarcode = useCallback((code: string) => {
    if (checkoutLock.current) return false;
    const scanned = findSaleOptionByBarcode(products, code);
    if (!scanned) {
      setBarcodeFeedback({ kind: "error", message: `No hay un producto activo con el código ${code.trim()}.` });
      return false;
    }
    const { product, presentation } = scanned;
    const measure = fractionalMeasure(product.sale_unit);
    if (measure) {
      setMeasuredProduct(product);
      setBarcodeFeedback({ kind: "success", message: `Introduce el ${measure.label.toLowerCase()} de ${product.name}.` });
      return true;
    }
    const name = presentation ? `${product.name} (${presentationLabel(presentation)})` : product.name;
    if (!addQuantity(product, 1, presentation)) {
      setBarcodeFeedback({ kind: "error", message: `No se pudo agregar ${name}. Revisa la existencia y el carrito.` });
      return false;
    }
    setBarcodeFeedback({ kind: "success", message: `${name} agregado al carrito.` });
    void playBarcodeSuccessSound();
    return true;
  }, [products, addQuantity]);

  return (
    <form method="post" onSubmit={(event) => {
      event.preventDefault();
      if (checkoutLock.current || pending) return;
      const form = new FormData(event.currentTarget);
      startTransition(() => action(form));
    }}>
      <fieldset disabled={pending} className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <input name="cart_slot" type="hidden" value={active} />
      <section className="min-w-0 pb-32 xl:pb-0">
        {state.demoComplete && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-accent p-3 text-sm" role="status">
            <span>Venta {Number(state.slot) + 1} completada en la demostración.</span>
            {resumeDemo !== undefined && <button className="font-semibold text-brand-strong" type="button" onClick={() => {
              selectCart(resumeDemo);
              setMobileCartOpen(true);
            }}>Continuar venta {resumeDemo + 1}</button>}
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            className="h-12 min-w-0 flex-1 rounded-xl border bg-surface px-4"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && features.enable_barcode_scanner && findSaleOptionByBarcode(products, query)) {
                event.preventDefault();
                addProductByBarcode(query);
                setQuery("");
              }
            }}
            placeholder="Buscar producto por nombre, SKU o código"
            ref={searchRef}
            value={query}
          />
          {features.enable_barcode_scanner && (
            <BarcodeScanner
              buttonClassName="border-brand bg-brand text-white hover:bg-brand-strong hover:text-white"
              buttonLabel="Escanear código de producto"
              feedback={barcodeFeedback}
              onOpen={prepareBarcodeSuccessSound}
              onScan={addProductByBarcode}
            />
          )}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div aria-label="Categorías de productos" className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1" ref={categoriesRef} role="group">
            <button className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${!category ? "bg-brand text-white" : "border bg-surface"}`} onClick={() => setCategory("")} type="button">Todos</button>
            {categories.map((name) => <button className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${category === name ? "bg-brand text-white" : "border bg-surface"}`} key={name} onClick={() => setCategory(name)} type="button">{name}</button>)}
          </div>
          <div aria-label="Vista del catálogo" className="flex shrink-0 rounded-xl border bg-surface p-1" role="group">
            <button aria-label="Ver productos en cuadrícula" aria-pressed={catalogView === "grid"} className={cn("grid size-8 place-items-center rounded-lg text-muted transition", catalogView === "grid" && "bg-accent text-brand-strong")} onClick={() => setCatalogView("grid")} type="button"><Grid2X2 className="size-4" /></button>
            <button aria-label="Ver productos como lista" aria-pressed={catalogView === "list"} className={cn("grid size-8 place-items-center rounded-lg text-muted transition", catalogView === "list" && "bg-accent text-brand-strong")} onClick={() => setCatalogView("list")} type="button"><List className="size-4" /></button>
          </div>
        </div>
        <div className={cn("mt-4 grid gap-3", catalogView === "grid" ? "grid-cols-2 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-1")}>
          {visible.map((product) => {
            const hasPresentations = Boolean(product.product_presentations?.length);
            return (
              <button
                className={cn("min-w-0 rounded-2xl border bg-surface text-left transition hover:border-brand", catalogView === "grid" ? "p-3 sm:p-4" : "flex items-center justify-between gap-4 p-4")}
                key={product.id}
                onClick={() => {
                  if (fractionalMeasure(product.sale_unit)) setMeasuredProduct(product);
                  else if (hasPresentations) setPresentationProductId(product.id);
                  else addQuantity(product, 1);
                }}
                type="button"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{product.name}</span>
                  {hasPresentations && <span className="block text-xs text-muted">Unidades y presentaciones</span>}
                  {features.use_stock && <span className="mt-1 block text-xs text-muted">{formatQuantity(product.stock_quantity, product.sale_unit)} disponibles</span>}
                </span>
                <span className={cn("block", catalogView === "grid" ? "mt-4" : "shrink-0 text-right")}>
                  <span className="block text-lg font-bold text-brand">{formatUnitPrice(product.sale_price, currencyConfig.baseCurrency)}{unitPriceSuffix(product.sale_unit)}</span>
                  <CurrencyEquivalents amount={product.sale_price} className={cn("mt-1", catalogView === "list" && "justify-end")} config={currencyConfig} />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {mobileCartOpen && <button aria-label="Minimizar carrito" className="fixed inset-0 z-20 bg-black/35 backdrop-blur-[1px] xl:hidden" onClick={() => setMobileCartOpen(false)} type="button" />}
      <aside className="fixed inset-x-3 bottom-[calc(4.5rem_+_env(safe-area-inset-bottom))] z-40 flex max-h-[calc(100dvh_-_10rem_-_env(safe-area-inset-bottom))] flex-col overflow-hidden rounded-2xl border bg-surface shadow-2xl xl:sticky xl:inset-x-auto xl:bottom-auto xl:top-0 xl:z-auto xl:max-h-[calc(100dvh_-_13rem)] xl:self-start xl:shadow-none">
        <div aria-label="Carritos de venta" role="group" className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-background p-1 m-2 xl:mx-4 xl:mt-4">
          {cartSlots.map((slot) => {
            const count = drafts[slot].items.length;
            const summary = count ? `${count} ${count === 1 ? "producto" : "productos"}` : "Vacía";
            return <button aria-label={`Venta ${slot + 1} ${summary}`} aria-pressed={active === slot} className={cn(
              "flex min-h-11 min-w-0 flex-wrap items-center justify-center gap-x-2 rounded-lg px-1.5 py-1.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none",
              active === slot ? "bg-brand text-white" : "text-muted hover:bg-surface hover:text-foreground",
            )} key={slot} onClick={() => selectCart(slot)} type="button">
              <span>Venta {slot + 1}</span>
              <span aria-hidden="true" className="inline-flex min-w-7 items-center justify-center gap-1 rounded-md bg-current/10 px-1 py-0.5 text-xs font-semibold tabular-nums">
                {count > 0 ? <><Package className="size-3.5" />{count}</> : <ShoppingCart className="size-3.5" />}
              </span>
            </button>;
          })}
        </div>
        <button aria-expanded={mobileCartOpen} aria-controls="pos-cart-details" className="flex min-h-11 w-full shrink-0 items-center gap-3 border-t px-4 text-left xl:hidden" onClick={() => setMobileCartOpen((open) => !open)} type="button">
          <ShoppingCart aria-hidden="true" className="size-5 shrink-0 text-brand" />
          <span className="min-w-0 flex-1 truncate text-sm font-bold" aria-live="polite">{money(total)}</span>
          <span className="flex items-center gap-1 text-xs font-semibold text-brand">{mobileCartOpen ? <><span>Cerrar carrito</span><ChevronDown className="size-4" /></> : <><span>Ver carrito</span><ChevronUp className="size-4" /></>}</span>
        </button>
        <div id="pos-cart-details" className={cn("min-h-0 flex-1 flex-col xl:flex", mobileCartOpen ? "flex" : "hidden")}>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 xl:px-5 xl:py-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShoppingCart className="size-5 text-brand" />
            <h2 className="font-bold">Venta {active + 1}</h2>
          </div>
          <div className="flex items-center gap-1">{draft.items.length > 0 && (
            <button
              className="min-h-9 rounded-lg px-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
              onClick={() => setShowClearDialog(true)}
              type="button"
            >
              Limpiar
            </button>
          )}</div>
        </div>
        <div className="mt-4 space-y-3">
          {unavailable.map((item) => (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 p-3 text-sm" key={cartLineKey(item.id, item.presentationId)}>
              <span>{item.name} cambió o ya no está disponible.</span>
              <button className="font-semibold text-brand" type="button"
                onClick={() => updateDraft({ items: draft.items.filter((entry) => entry !== item) })}>Quitar</button>
            </div>
          ))}
          {cart.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              Selecciona productos para comenzar.
            </p>
          ) : (
            lines.map((line) => {
              const { product, quantity, presentation } = line;
              const displayName = presentation ? `${product.name} (${presentationLabel(presentation)})` : product.name;
              return (
                <div className="rounded-xl bg-background p-3" key={cartLineKey(product.id, presentation?.id)}>
                  <div className="flex justify-between gap-2">
                    <p className="text-sm font-semibold">{displayName}</p>
                    <button
                      aria-label={`Quitar ${displayName}`}
                      onClick={() => setQuantity(product, 0, presentation)}
                      type="button"
                    >
                      <Trash2 className="size-4 text-red-600" />
                    </button>
                  </div>
                  {features.use_stock && (reserved.get(product.id) ?? 0) > product.stock_quantity && (
                    <p className="mt-2 text-xs font-semibold text-red-600" role="alert">
                      Quedan {formatQuantity(product.stock_quantity, product.sale_unit)}. Ajusta la cantidad.
                    </p>
                  )}
                  <div className="mt-3 flex items-center justify-between">
                    {fractionalMeasure(product.sale_unit) ? <button className="min-h-9 rounded-lg border px-3 text-sm font-bold" onClick={() => setMeasuredProduct(product)} type="button">{formatQuantity(quantity, product.sale_unit)} · Editar</button> : <div className="flex items-center gap-2">
                      <button
                        className="grid size-8 place-items-center rounded-lg border"
                        onClick={() => setQuantity(product, quantity - 1, presentation)}
                        type="button"
                      >
                        <Minus className="size-3" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold">
                        {quantity}
                      </span>
                      <button
                        className="grid size-8 place-items-center rounded-lg border"
                        onClick={() => setQuantity(product, quantity + 1, presentation)}
                        type="button"
                      >
                        <Plus className="size-3" />
                      </button>
                    </div>}
                    <span className="text-right">
                      <span className="block text-sm font-semibold">{formatMoney(line.subtotal, currencyConfig.baseCurrency)}</span>
                      <CurrencyEquivalents className="justify-end" values={rates.map((rate) => ({
                        currency: rate.currency,
                        amount: convertLineAmount(line, rate),
                      }))} />
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <input
          name="items"
          type="hidden"
          value={JSON.stringify(
            lines.map(({ product, quantity, saleUnit, unitPrice, presentation }) => ({
              product_id: product.id,
              quantity,
              sale_unit: saleUnit,
              unit_price: unitPrice,
              presentation_id: presentation?.id,
              units_per_presentation: presentation?.units_per_presentation,
            })),
          )}
        />
        {features.enable_credits && (
          <div className="mt-5 grid grid-cols-2 rounded-xl bg-background p-1">
            <button className={`min-h-10 rounded-lg text-sm font-semibold ${saleType === "cash" ? "bg-surface shadow-sm" : "text-muted"}`} onClick={() => updateDraft({ saleType: "cash" })} type="button">Contado</button>
            <button className={`min-h-10 rounded-lg text-sm font-semibold ${saleType === "credit" ? "bg-surface shadow-sm" : "text-muted"}`} onClick={() => updateDraft({ saleType: "credit" })} type="button">Crédito</button>
          </div>
        )}
        <input name="sale_type" type="hidden" value={saleType} />
        <input name="exchange_rates" type="hidden" value={JSON.stringify(rates)} />
        {showCustomer && <label className="mt-4 grid gap-1.5 text-sm font-semibold">
          Cliente {saleType === "cash" && <span className="font-normal text-muted">(opcional)</span>}
          <select className="h-11 rounded-xl border bg-surface px-3 text-foreground" name="customer_id"
            onChange={(event) => updateDraft({ customerId: event.target.value })} required={saleType === "credit"} value={selectedCustomerId}>
            <option value="">{saleType === "cash" ? "Venta sin cliente" : "Selecciona"}</option>
            {missingCustomer && <option value={selectedCustomerId} disabled>Cliente ya no disponible</option>}
            {customers.filter((customer) => customer.is_active).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
          </select>
        </label>}
        {saleType === "credit" && <label className="mt-3 grid gap-1.5 text-sm font-semibold">
          Fecha de vencimiento
          <input className="h-11 rounded-xl border px-3" min={new Date().toISOString().slice(0, 10)}
            name="due_date" onChange={(event) => updateDraft({ dueDate: event.target.value })} required type="date" value={draft.dueDate} />
        </label>}
        {selectedCustomer && selectedCustomer.overdue_count > 0 && <div aria-live="polite" className="mt-4 flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-100" role="alert"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" /><div><p className="text-sm font-bold">Cliente con cuenta vencida</p><p className="mt-1 text-xs leading-5">{selectedCustomer.name} tiene {selectedCustomer.overdue_count} {selectedCustomer.overdue_count === 1 ? "cuenta vencida" : "cuentas vencidas"} por {formatMoney(selectedCustomer.overdue_balance, currencyConfig.baseCurrency)}. Tenlo presente antes de confirmar la venta.</p></div></div>}
        {saleType === "cash" && <>
        <div className="mt-5 grid gap-3">
        {payments.map((payment, index) => {
          const { isCash, autoAmount, netCents, cash } = paymentDetails[index];
          return (
            <div className="grid gap-2" key={index}>
              <div className="flex items-end gap-2">
                <label className="grid min-w-0 flex-1 gap-2 text-sm font-semibold">
                  {index === 0 ? "Método de pago" : `Método de pago ${index + 1}`}
                  <select className="h-11 min-w-0 rounded-xl border bg-surface px-3 text-foreground"
                    onChange={(event) => updatePayment(index, { payment_method_id: event.target.value, cash_received: undefined })}
                    required value={payment.payment_method_id}>
                    <option value="">Selecciona</option>
                    {activeMethods.filter((method) => !payments.some((entry, position) => position !== index && entry.payment_method_id === method.id))
                      .map((method) => <option key={method.id} value={method.id}>{formatMethodOption(method)}</option>)}
                  </select>
                </label>
                {index > 0 && <button aria-label={`Quitar pago ${index + 1}`} className="grid size-11 shrink-0 place-items-center text-red-600"
                  onClick={() => setPayments((current) => current.filter((_, position) => position !== index))} type="button"><Trash2 className="size-4" /></button>}
              </div>
              {!autoAmount && payment.payment_method_id && <label className="grid gap-1 text-sm font-semibold">
                Monto aplicado ({currencyConfig.baseCurrency})
                <input aria-label="Monto aplicado" className="h-11 rounded-xl border px-3" min="0.01" max="999999999999.99"
                  onChange={(event) => updatePayment(index, { amount: Number(event.target.value) })}
                  required step="0.01" type="number" inputMode="decimal" value={payment.amount || ""} />
              </label>}
              {isCash && cash && (
                <div className="grid gap-2 rounded-xl border bg-background p-3">
                  {!cash.rateAvailable ? (
                    <p className="text-xs font-semibold text-red-600" role="alert">
                      Activa una tasa vigente para {cash.cashCurrency} en Configuración → Monedas o elige otro método de pago.
                    </p>
                  ) : (
                    <>
                      {cash.isSecondaryCurrency ? (
                        <p className="text-sm">
                          Por cobrar en efectivo: <strong>{formatCashAmount(cash.due, cash.cashCurrency, currencyConfig.baseCurrency)}</strong>
                          {payments.length > 1 && <span className="ml-1 text-xs text-muted">({money(netCents / 100)})</span>}
                        </p>
                      ) : (
                        payments.length > 1 && autoAmount && <p className="text-sm">Por cobrar en efectivo: <strong>{money(netCents / 100)}</strong></p>
                      )}
                      <label className="grid gap-1 text-sm font-semibold">
                        Efectivo recibido ({cash.cashCurrency})
                        <input className="h-11 min-w-0 rounded-xl border bg-surface px-3" min="0.01" max="999999999999.99"
                          onChange={(event) => updatePayment(index, { cash_received: event.target.value })}
                          placeholder="Pago exacto si se deja vacío" step="0.01" type="number" inputMode="decimal" value={payment.cash_received ?? ""} />
                      </label>
                      <div aria-live="polite" className="space-y-0.5">
                        <p className={cn("text-sm font-bold", cash.differenceCents < 0 ? "text-red-600" : "text-brand-strong")}>
                          {cash.differenceCents < 0
                            ? `Faltan ${formatCashAmount(cash.shortfall, cash.cashCurrency, currencyConfig.baseCurrency)}`
                            : `Vuelto: ${formatCashAmount(cash.change, cash.cashCurrency, currencyConfig.baseCurrency)}`}
                        </p>
                        {cash.differenceCents > 0 && !cash.isSecondaryCurrency && cash.changeEquivalents.length > 0 && (
                          <p className="text-xs text-muted">
                            Equivalente vuelto: {cash.changeEquivalents.map((entry) => formatCurrencyAmount(entry.amount, entry.currency)).join(" · ")}
                          </p>
                        )}
                        {cash.differenceCents > 0 && cash.isSecondaryCurrency && cash.baseChangeReference !== null && (
                          <p className="text-xs text-muted">
                            Referencia: {money(cash.baseChangeReference)}
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
        </div>
        {payments.length < Math.min(5, activeMethods.length) && (
          <button className="mt-2 text-sm font-semibold text-brand" onClick={() => setPayments((current) => [...current.map((payment, index) => index === 0 && current.length === 1 ? { ...payment, amount: total } : payment), emptyPayment])} type="button">
            + Combinar otro método
          </button>
        )}
        <input
          name="payments"
          type="hidden"
          value={JSON.stringify(
            payments.map((payment, index) => {
              const detail = paymentDetails[index];
              return {
                payment_method_id: payment.payment_method_id,
                amount: detail.netCents / 100,
                ...(detail.cash?.received !== undefined ? { cash_received: detail.cash.received } : {}),
                ...(detail.cash?.isSecondaryCurrency ? { cash_currency: detail.cash.cashCurrency } : {}),
              };
            }),
          )}
        />
        <input name="currency_code" type="hidden" value={currencyConfig.baseCurrency} />
        </>}
        {((features.allow_discounts && !discountOpen) || (features.allow_sale_notes && !noteOpen)) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {features.allow_discounts && !discountOpen && (
              <button
                aria-expanded={false}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border bg-background px-3 text-xs font-semibold text-muted transition hover:border-brand hover:text-brand-strong"
                onClick={() => setExtraOpen("discount", true)}
                type="button"
              >
                <Plus aria-hidden="true" className="size-3.5" /> Descuento
              </button>
            )}
            {features.allow_sale_notes && !noteOpen && (
              <button
                aria-expanded={false}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border bg-background px-3 text-xs font-semibold text-muted transition hover:border-brand hover:text-brand-strong"
                onClick={() => setExtraOpen("note", true)}
                type="button"
              >
                <Plus aria-hidden="true" className="size-3.5" /> Nota
              </button>
            )}
          </div>
        )}
        {discountOpen ? (
          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-semibold" htmlFor="pos-discount-input">Descuento</label>
              <button
                className="text-xs font-semibold text-muted hover:text-brand"
                onClick={() => {
                  updateDraft({ discount: 0 });
                  setExtraOpen("discount", false);
                }}
                type="button"
              >
                {discount > 0 ? "Quitar" : "Ocultar"}
              </button>
            </div>
            <input
              className="mt-1.5 h-11 w-full rounded-xl border px-3"
              id="pos-discount-input"
              max={subtotal}
              min="0"
              name="discount"
              onChange={(event) => {
                setExtraOpen("discount", true);
                updateDraft({ discount: Number(event.target.value) });
              }}
              step="0.01"
              type="number"
              value={discount}
            />
          </div>
        ) : (
          <input name="discount" type="hidden" value="0" />
        )}
        {noteOpen ? (
          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-semibold" htmlFor="pos-note-input">Nota</label>
              <button
                className="text-xs font-semibold text-muted hover:text-brand"
                onClick={() => {
                  updateDraft({ note: "" });
                  setExtraOpen("note", false);
                }}
                type="button"
              >
                {draft.note.trim().length > 0 ? "Quitar" : "Ocultar"}
              </button>
            </div>
            <textarea
              className="mt-1.5 min-h-20 w-full rounded-xl border p-3"
              id="pos-note-input"
              maxLength={500}
              name="note"
              onChange={(event) => {
                setExtraOpen("note", true);
                updateDraft({ note: event.target.value });
              }}
              value={draft.note}
            />
          </div>
        ) : (
          <input name="note" type="hidden" value="" />
        )}
        </div>
        <div className="shrink-0 border-t bg-surface p-4 xl:px-5 xl:py-4">
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatMoney(subtotal, currencyConfig.baseCurrency)}</span>
            </div>
            <div className="flex justify-between text-lg font-bold">
              <span>Total</span>
              <span>{formatMoney(total, currencyConfig.baseCurrency)}</span>
            </div>
            <CurrencyEquivalents className="justify-end text-right" values={equivalents} />
            {saleType === "cash" && payments.length > 1 && (
              <div className="flex justify-between text-xs">
                <span>Por asignar</span>
                <span className={unassignedCents === 0 ? "text-brand" : "text-red-600"}>
                  {money(unassignedCents / 100)}
                </span>
              </div>
            )}
          </div>
          {state.error && state.slot === active && (
            <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">
              {state.error}
            </p>
          )}
          <Button
            className="mt-3.5 h-12 w-full"
            disabled={
              pending ||
              cart.length === 0 ||
              unavailable.length > 0 || exceedsStock || missingCustomer ||
              discount > subtotal ||
              (saleType === "cash" && (invalidPayments || unassignedCents !== 0))
            }
            type="submit"
          >
            {pending ? "Confirmando..." : "Confirmar venta"}
          </Button>
        </div>
        </div>
      </aside>
      {presentationProduct && <PresentationDialog
        key={presentationProduct.id}
        product={presentationProduct}
        availableUnits={features.use_stock ? Math.max(0, presentationProduct.stock_quantity - stockUsed(draft.items, presentationProduct.id)) : null}
        config={currencyConfig}
        onClose={() => setPresentationProductId(undefined)}
        onConfirm={(quantity, presentation) => {
          const added = addQuantity(presentationProduct, quantity, presentation);
          if (added) setPresentationProductId(undefined);
          return added;
        }}
      />}
      {measuredProduct && <MeasureDialog config={currencyConfig} current={cart.find((item) => item.product.id === measuredProduct.id)?.quantity ?? 0} onClose={() => setMeasuredProduct(null)} onConfirm={(quantity) => { setQuantity(measuredProduct, quantity); setMeasuredProduct(null); void playBarcodeSuccessSound(); }} product={measuredProduct} useStock={features.use_stock} />}
      {showClearDialog && (
        <div aria-labelledby="clear-cart-title" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-sm" role="dialog">
          <div className="w-full max-w-sm rounded-3xl border bg-surface p-6 shadow-2xl">
            <h3 className="text-lg font-bold" id="clear-cart-title">¿Vaciar Venta {active + 1}?</h3>
            <p className="mt-2 text-sm leading-6 text-muted">Se eliminarán los productos y los datos de esta venta.</p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button className="min-h-11 rounded-xl border bg-surface text-sm font-semibold" onClick={() => setShowClearDialog(false)} type="button">Cancelar</button>
              <button className="min-h-11 rounded-xl bg-red-700 text-sm font-semibold text-white hover:bg-red-800" onClick={() => {
                store.clear(active);
                setOpenExtras((current) => ({ ...current, [active]: {} }));
                setShowClearDialog(false);
              }} type="button">Limpiar carrito</button>
            </div>
          </div>
        </div>
      )}
      </fieldset>
    </form>
  );
}
