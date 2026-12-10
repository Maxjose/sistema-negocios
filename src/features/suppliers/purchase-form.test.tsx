import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { registerPurchase } from "./actions";
import { PurchaseForm } from "./purchase-form";

vi.mock("./actions", () => ({ registerPurchase: vi.fn(async () => ({ error: "Revisa la factura." })) }));

afterEach(cleanup);

it("mantiene la factura a crédito y la cantidad en litros si el servidor devuelve un error", async () => {
  render(<PurchaseForm
    currency="USD"
    products={[{ id: "juice", name: "Jugo", sku: null, supplier_id: "supplier", sale_unit: "liter", cost_price: "2.3456", stock_quantity: 2000, low_stock_threshold: 500 }]}
    requestId="request"
    selected="supplier"
    suppliers={[{ id: "supplier", name: "Proveedor", is_active: true }]}
    today="2026-12-09"
    useStock
  />);
  const invoice = screen.getByLabelText("Número de factura") as HTMLInputElement;
  fireEvent.change(invoice, { target: { value: "F-001" } });
  fireEvent.change(screen.getByLabelText("Condición de pago"), { target: { value: "credit" } });
  const dueDate = screen.getByLabelText("Fecha de vencimiento") as HTMLInputElement;
  fireEvent.change(dueDate, { target: { value: "2026-12-30" } });
  const line = within(screen.getByRole("group", { name: "Producto 1" }));
  fireEvent.change(line.getByLabelText("Producto", { exact: true }), { target: { value: "juice" } });
  const quantity = line.getByLabelText("Cantidad (L)") as HTMLInputElement;
  fireEvent.change(quantity, { target: { value: "0.5" } });
  fireEvent.click(line.getByLabelText("Actualizar costo en el catálogo"));
  fireEvent.click(screen.getByRole("button", { name: "Registrar compra" }));

  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Revisa la factura."));
  expect(invoice.value).toBe("F-001");
  expect(dueDate.value).toBe("2026-12-30");
  expect(quantity.value).toBe("0.5");
  const form = vi.mocked(registerPurchase).mock.calls[0][1];
  expect(form.get("id")).toBe("request");
  expect(form.get("paymentType")).toBe("credit");
  expect(JSON.parse(String(form.get("items")))).toEqual([
    { product_id: "juice", sale_unit: "liter", quantity: "0.5", unit_cost: "2.3456", update_cost: true },
  ]);
});
