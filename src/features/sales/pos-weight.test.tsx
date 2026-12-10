import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PosForm } from "./pos-form";
import type { Product } from "@/features/catalog/types";

vi.mock("./actions", () => ({ confirmSale: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("./barcode-sound", () => ({ playBarcodeSuccessSound: vi.fn(), prepareBarcodeSuccessSound: vi.fn() }));
Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value() { this.setAttribute("open", ""); } });
const product: Product = { id: "00000000-0000-4000-8000-000000000001", name: "Queso", pricing_mode: "fixed", markup_percent: null, sale_unit: "weight", cost_price: 6, sale_price: 10, stock_quantity: 2000, low_stock_threshold: 500, is_active: true, sku: null, description: null, image_path: null, category_id: null, categories: null, created_at: "2026-10-08" };
const props = { products: [product], methods: [], customers: [], currencyConfig: { baseCurrency: "USD", enabled: false, currencies: [] }, features: { use_stock: true, allow_discounts: true, allow_sale_notes: true, enable_customers: false, enable_credits: false, enable_suppliers: false, enable_stock_adjustments: false, enable_multicurrency: false, enable_barcode_scanner: false } };
afterEach(() => { cleanup(); sessionStorage.clear(); });

describe("weighted cart", () => {
  it("adds and edits grams without treating them as unit counts", () => {
    const { container } = render(<PosForm {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Queso.*disponibles/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("spinbutton", { name: "Peso" }), { target: { value: "350" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));
    expect(JSON.parse((container.querySelector('input[name="items"]') as HTMLInputElement).value)).toEqual([{ product_id: product.id, quantity: 350, sale_unit: "weight", unit_price: 10 }]);
    fireEvent.click(screen.getByRole("button", { name: /350 g · Editar/ }));
    fireEvent.change(screen.getByRole("combobox", { name: "Medida" }), { target: { value: "kg" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Peso" }), { target: { value: "1.2" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar peso" }));
    expect(JSON.parse((container.querySelector('input[name="items"]') as HTMLInputElement).value)[0].quantity).toBe(1200);
  });
  it("blocks excessive stock and partial grams", () => {
    render(<PosForm {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Queso.*disponibles/ }));
    const input = screen.getByRole("spinbutton", { name: "Peso" });
    fireEvent.change(input, { target: { value: "2001" } });
    expect((screen.getByRole("button", { name: "Agregar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: "0.5" } });
    expect((screen.getByRole("button", { name: "Agregar" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("allows weighed sales without stock enabled", () => {
    render(<PosForm {...props} features={{ ...props.features, use_stock: false }} />);
    fireEvent.click(screen.getByRole("button", { name: /Queso/ }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Peso" }), { target: { value: "3000" } });
    expect((screen.getByRole("button", { name: "Agregar" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

it("adds milliliters and edits the same portion in liters", () => {
  const juice: Product = { ...product, name: "Jugo", sale_unit: "liter", sale_price: "2.3456" };
  const { container } = render(<PosForm {...props} products={[juice]} />);
  const itemsField = container.querySelector<HTMLInputElement>('input[name="items"]')!;
  fireEvent.click(screen.getByRole("button", { name: /Jugo.*disponibles/ }));
  const volume = screen.getByRole<HTMLInputElement>("spinbutton", { name: "Volumen" });
  const measure = screen.getByRole<HTMLSelectElement>("combobox", { name: "Medida" });
  expect([...measure.options].map((option) => option.value)).toEqual(["ml", "L"]);
  fireEvent.change(volume, { target: { value: "2001" } });
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Agregar" }).disabled).toBe(true);
  fireEvent.change(volume, { target: { value: "500" } });
  expect(within(screen.getByRole("dialog")).getByText(/1,17/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
  expect(JSON.parse(itemsField.value)).toEqual([
    { product_id: juice.id, quantity: 500, sale_unit: "liter", unit_price: "2.3456" },
  ]);
  fireEvent.click(screen.getByRole("button", { name: /500 ml · Editar/ }));
  fireEvent.change(screen.getByRole("combobox", { name: "Medida" }), { target: { value: "L" } });
  const editVolume = screen.getByRole<HTMLInputElement>("spinbutton", { name: "Volumen" });
  expect(editVolume.value).toBe("0.5");
  fireEvent.change(editVolume, { target: { value: "1.25" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar volumen" }));
  expect(JSON.parse(itemsField.value)[0].quantity).toBe(1250);
});

it("applies only the remaining balance in cash and previews change for a mixed payment", () => {
  const { container } = render(<PosForm {...props} products={[{ ...product, sale_price: 12 }]} methods={[
    { id: "cash", name: "Efectivo", is_cash: true, is_active: true, display_order: 0 },
    { id: "transfer", name: "Transferencia", is_cash: false, is_active: true, display_order: 1 },
  ]} />);
  fireEvent.click(screen.getByRole("button", { name: /Queso.*disponibles/ }));
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByRole("spinbutton", { name: "Peso" }), { target: { value: "1000" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));
  fireEvent.change(screen.getByLabelText("Método de pago"), { target: { value: "transfer" } });
  expect(screen.queryByLabelText(/Efectivo recibido/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Combinar otro método/ }));
  fireEvent.change(screen.getByLabelText("Monto aplicado"), { target: { value: "5" } });
  fireEvent.change(screen.getByLabelText("Método de pago 2"), { target: { value: "cash" } });
  const received = screen.getByLabelText(/Efectivo recibido/);
  fireEvent.change(received, { target: { value: "6" } });
  expect(screen.getByText(/Faltan/)).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Confirmar venta" }).disabled).toBe(true);
  fireEvent.change(received, { target: { value: "10" } });
  expect(screen.getByText(/Vuelto:.*3,00/)).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Confirmar venta" }).disabled).toBe(false);
  expect(JSON.parse(container.querySelector<HTMLInputElement>('input[name="payments"]')!.value)).toEqual([
    { payment_method_id: "transfer", amount: 5 },
    { payment_method_id: "cash", amount: 7, cash_received: 10 },
  ]);
});

const unit = { ...product, name: "Café", sale_unit: "unit" as const };
const cartProps = {
  ...props,
  products: [unit],
  methods: [{ id: "cash", name: "Efectivo", is_cash: true, is_active: true, display_order: 0 }],
};
const selectSale = (number: number) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Venta ${number} `) }));
const addCoffee = () => fireEvent.click(screen.getByRole("button", { name: /Café.*disponibles/ }));

it("restores both drafts after remount and isolates them by business and user", () => {
  const first = render(<PosForm {...cartProps} draftScope="store-a:user-a" />);
  addCoffee();
  expect(screen.queryByLabelText("Nota")).toBeNull();
  expect(screen.queryByLabelText("Descuento")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Nota" }));
  fireEvent.click(screen.getByRole("button", { name: "Descuento" }));
  fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "Pedido grande" } });
  fireEvent.change(screen.getByLabelText("Descuento"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Método de pago"), { target: { value: "cash" } });
  fireEvent.change(screen.getByLabelText(/Efectivo recibido/), { target: { value: "20" } });
  selectSale(2);
  addCoffee();
  expect(screen.queryByLabelText("Nota")).toBeNull();
  expect(screen.queryByLabelText("Descuento")).toBeNull();
  first.unmount();

  const restored = render(<PosForm {...cartProps} draftScope="store-a:user-a" />);
  expect(screen.getByRole("button", { name: /^Venta 2 / }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByLabelText("Nota")).toBeNull();
  selectSale(1);
  expect((screen.getByLabelText("Nota") as HTMLTextAreaElement).value).toBe("Pedido grande");
  expect((screen.getByLabelText("Descuento") as HTMLInputElement).value).toBe("2");
  expect((screen.getByLabelText(/Efectivo recibido/) as HTMLInputElement).value).toBe("20");
  expect(screen.getByText(/Vuelto:.*12,00/)).toBeTruthy();
  restored.unmount();

  render(<PosForm {...cartProps} draftScope="store-a:user-b" />);
  expect(screen.getAllByRole("button", { name: /^Venta [12] Vacía$/ })).toHaveLength(2);
});

it("keeps both drafts on a checkout error and clears only the confirmed draft", async () => {
  const confirm = vi.fn()
    .mockResolvedValueOnce({ error: "Error de prueba" })
    .mockResolvedValueOnce({ saleId: "demo" });
  render(<PosForm {...cartProps} demo confirmAction={confirm} />);
  addCoffee();
  fireEvent.click(screen.getByRole("button", { name: "Nota" }));
  fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "Conservar" } });
  selectSale(2);
  addCoffee();
  fireEvent.change(screen.getByLabelText("Método de pago"), { target: { value: "cash" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar venta" }));
  await screen.findByText("Error de prueba");
  expect(screen.getByRole("button", { name: "Venta 2 1 producto" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar venta" }));
  await screen.findByRole("button", { name: "Continuar venta 1" });
  expect(screen.getByRole("button", { name: "Venta 2 Vacía" })).toBeTruthy();
  expect((screen.getByLabelText("Nota") as HTMLTextAreaElement).value).toBe("Conservar");
  expect(confirm.mock.calls[1][1].get("cart_slot")).toBe("1");
  expect(confirm.mock.calls[1][1].get("discount")).toBe("0");
  expect(confirm.mock.calls[1][1].get("note")).toBe("");
});

it("marks an item when stock falls while a draft is open", async () => {
  const { rerender } = render(<PosForm {...cartProps} />);
  addCoffee();
  selectSale(2);
  rerender(<PosForm {...cartProps} products={[{ ...unit, stock_quantity: 0 }]} />);
  selectSale(1);
  await waitFor(() => expect(screen.getByText(/Quedan 0.*Ajusta la cantidad/)).toBeTruthy());
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Confirmar venta" }).disabled).toBe(true);
});

describe("presentaciones de venta", () => {
  const pack = { id: "00000000-0000-4000-8000-000000000020", name: "Caja", units_per_presentation: 20, sale_price: 4, barcode: "CAJA-20" };
  const productWithPack = { ...unit, stock_quantity: 23, sale_price: 0.25, product_presentations: [pack] };

  it("comparte existencia con las unidades y suma el redondeo por presentación", () => {
    const config = {
      baseCurrency: "USD", enabled: true,
      currencies: [{
        id: "VES", currency_code: "VES" as const, is_enabled: true, rate_mode: "manual" as const, manual_rate: 100.6,
        adjustment_percent: 0, rounding_increment: 1, display_order: 0, automatic_rate: null,
        automatic_source: null, automatic_effective_date: null, automatic_status: null, effective_rate: 100.6,
      }],
    };
    const { container } = render(<PosForm {...cartProps} currencyConfig={config} products={[productWithPack]} />);
    addCoffee();
    let dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Cantidad"), { target: { value: "3" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));
    addCoffee();
    dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Presentación"), { target: { value: pack.id } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));
    expect(screen.getByText("Café (Caja × 20)")).toBeTruthy();
    expect(screen.getByText(/481,00/)).toBeTruthy();
    expect(JSON.parse(container.querySelector<HTMLInputElement>('input[name="items"]')!.value)).toEqual([
      { product_id: unit.id, quantity: 3, sale_unit: "unit", unit_price: 0.25 },
      { product_id: unit.id, quantity: 1, sale_unit: "unit", unit_price: 4, presentation_id: pack.id, units_per_presentation: 20 },
    ]);
    addCoffee();
    dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole<HTMLButtonElement>("button", { name: "Agregar" }).disabled).toBe(true);
  });

  it("agrega la caja directamente al escanear su código", () => {
    const { container } = render(<PosForm {...cartProps} features={{ ...props.features, enable_barcode_scanner: true }} products={[productWithPack]} />);
    const search = screen.getByPlaceholderText(/Buscar producto/);
    fireEvent.change(search, { target: { value: "caja-20" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(JSON.parse(container.querySelector<HTMLInputElement>('input[name="items"]')!.value)).toMatchObject([
      { product_id: unit.id, quantity: 1, presentation_id: pack.id, units_per_presentation: 20 },
    ]);
  });
});

describe("efectivo y vuelto multimoneda en caja", () => {
  const vesConfig = {
    baseCurrency: "USD",
    enabled: true,
    currencies: [{
      id: "ves",
      currency_code: "VES",
      is_enabled: true,
      rate_mode: "manual" as const,
      manual_rate: 45.2,
      adjustment_percent: 0,
      rounding_increment: 1,
      display_order: 0,
      automatic_rate: null,
      automatic_source: null,
      automatic_effective_date: null,
      automatic_status: null,
      effective_rate: 45.2,
    }],
  };
  const multiMethods = [
    { id: "cash-usd", name: "Efectivo USD", is_cash: true, cash_currency: null, is_active: true, display_order: 0 },
    { id: "cash-ves", name: "Efectivo Bs", is_cash: true, cash_currency: "VES", is_active: true, display_order: 1 },
    { id: "pm", name: "Pago Móvil", is_cash: false, cash_currency: null, is_active: true, display_order: 2 },
  ];

  it("muestra equivalente en bolívares al cobrar en Efectivo USD y cobra en bolívares al elegir Efectivo Bs", () => {
    const { container } = render(
      <PosForm {...cartProps} currencyConfig={vesConfig} methods={multiMethods} />,
    );
    addCoffee();

    fireEvent.change(screen.getByLabelText("Método de pago"), { target: { value: "cash-usd" } });
    fireEvent.change(screen.getByLabelText("Efectivo recibido (USD)"), { target: { value: "20" } });
    expect(screen.getByText(/Vuelto:.*10,00/)).toBeTruthy();
    expect(screen.getByText(/Equivalente vuelto:.*452,00/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Método de pago"), { target: { value: "cash-ves" } });
    expect(screen.getByText(/Por cobrar en efectivo:/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Efectivo recibido (VES)"), { target: { value: "400" } });
    expect(screen.getByText(/Faltan.*52,00/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Confirmar venta" }).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Efectivo recibido (VES)"), { target: { value: "500" } });
    expect(screen.getByText(/Vuelto:.*48,00/)).toBeTruthy();
    expect(screen.getByText(/Referencia:.*1,06/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Confirmar venta" }).disabled).toBe(false);
    expect(JSON.parse(container.querySelector<HTMLInputElement>('input[name="payments"]')!.value)).toEqual([
      { payment_method_id: "cash-ves", amount: 10, cash_received: 500, cash_currency: "VES" },
    ]);
  });

  it("calcula automáticamente en bolívares el resto pendiente al combinar Efectivo USD con Efectivo Bs", () => {
    const { container } = render(
      <PosForm {...cartProps} currencyConfig={vesConfig} methods={multiMethods} />,
    );
    addCoffee();
    fireEvent.change(screen.getByLabelText("Método de pago"), { target: { value: "cash-usd" } });
    fireEvent.click(screen.getByRole("button", { name: /Combinar otro método/ }));
    fireEvent.change(screen.getByLabelText("Método de pago 2"), { target: { value: "cash-ves" } });
    fireEvent.change(screen.getByLabelText("Monto aplicado"), { target: { value: "6" } });

    // Remaining USD 4.00 at 45.20 rounded up to 1 Bs = Bs 181,00
    expect(screen.getByText(/181,00/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Efectivo recibido (VES)"), { target: { value: "200" } });
    expect(screen.getByText(/Vuelto:.*19,00/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Confirmar venta" }).disabled).toBe(false);
    expect(JSON.parse(container.querySelector<HTMLInputElement>('input[name="payments"]')!.value)).toEqual([
      { payment_method_id: "cash-usd", amount: 6 },
      { payment_method_id: "cash-ves", amount: 4, cash_received: 200, cash_currency: "VES" },
    ]);
  });
});

it("uses the mouse wheel for categories only while the row can scroll in that direction", () => {
  render(<PosForm {...props} />);
  const categories = screen.getByRole("group", { name: "Categorías de productos" });
  Object.defineProperties(categories, {
    clientWidth: { value: 200 },
    scrollWidth: { value: 400, configurable: true },
  });
  const wheel = (deltaY: number, options: WheelEventInit = {}) =>
    new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY, ...options });

  expect(screen.getByPlaceholderText(/Buscar producto/).dispatchEvent(wheel(60))).toBe(true);
  expect(categories.dispatchEvent(wheel(-60))).toBe(true);
  expect(categories.dispatchEvent(wheel(60))).toBe(false);
  expect(categories.scrollLeft).toBe(60);

  expect(categories.dispatchEvent(wheel(0, { deltaX: 20 }))).toBe(true);
  expect(categories.dispatchEvent(wheel(40, { ctrlKey: true }))).toBe(true);
  expect(categories.scrollLeft).toBe(60);
  expect(categories.dispatchEvent(wheel(-30))).toBe(false);
  expect(categories.scrollLeft).toBe(30);

  expect(categories.dispatchEvent(wheel(200))).toBe(false);
  expect(categories.scrollLeft).toBe(200);
  expect(categories.dispatchEvent(wheel(60))).toBe(true);

  categories.scrollLeft = 0;
  Object.defineProperty(categories, "scrollWidth", { value: 200 });
  expect(categories.dispatchEvent(wheel(60))).toBe(true);
  expect(categories.scrollLeft).toBe(0);
});
