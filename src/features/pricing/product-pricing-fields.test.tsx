import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProductPricingFields } from "./product-pricing-fields";

afterEach(cleanup);
const config = { globalMarkupPercent: 30, currencyCode: "USD", linkedProducts: 0 };
describe("product price modes", () => {
  it("switches price controls and recalculates from cost and percentage", () => {
    const { container } = render(<ProductPricingFields byWeight={false} config={config} />);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Precio de costo" }), { target: { value: "10" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Precio de venta" }), { target: { value: "19" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "individual" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: /Incremento individual/ }), { target: { value: "20" } });
    expect(screen.getByText(/12[,.]00/)).toBeTruthy();
    expect(container.querySelector('input[name="sale_price"]')).toBeNull();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "global" } });
    expect(screen.getByText(/13[,.]00/)).toBeTruthy();
    expect(container.querySelector('input[name="markup_percent"]')).toBeNull();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Precio de costo" }), { target: { value: "20" } });
    expect(screen.getByText(/26[,.]00/)).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "fixed" } });
    expect((screen.getByRole("spinbutton", { name: "Precio de venta" }) as HTMLInputElement).value).toBe("19");
  });
  it("requires configuring the global rate and labels prices per kilo", () => {
    render(<ProductPricingFields byWeight config={{ ...config, globalMarkupPercent: null }} />);
    expect((screen.getByRole("option", { name: /Porcentaje global/ }) as HTMLOptionElement).disabled).toBe(true);
    expect(screen.getByRole("spinbutton", { name: "Precio de costo por kilo" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Configuración/ }).getAttribute("href")).toBe("/settings?tab=pricing");
  });
});
