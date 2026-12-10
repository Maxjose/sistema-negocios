import { describe, expect, it } from "vitest";
import { convertLineAmount, convertSaleEquivalent, convertUnitAmount, effectiveRate, formatCurrencyAmount, roundConverted } from "@/features/currency/conversion";
import { invoiceWhatsappUrl } from "@/features/customers/whatsapp";

const rate = { currency: "VES", rate: 100.6, increment: 1 };
it("converts the full unit price before rounding each amount in bolívares", () => {
  const rate = { currency: "VES", rate: 100, increment: 1 };
  expect(convertUnitAmount("0.1001", rate)).toBe(11);
  expect(convertLineAmount({ unitPrice: "0.1001", quantity: 3, saleUnit: "unit", subtotal: 0.3 }, rate)).toBe(33);
});

const units = (quantity: number) => ({ unitPrice: 1, quantity, saleUnit: "unit" as const, subtotal: quantity });

describe("currency conversion", () => {
  it("applies the business adjustment only to automatic rates", () => {
    expect(effectiveRate({ automaticRate: 100, manualRate: null, mode: "automatic", adjustmentPercent: 3 })).toBe(103);
    expect(effectiveRate({ automaticRate: 100, manualRate: 120, mode: "manual", adjustmentPercent: 3 })).toBe(120);
  });

  it("rounds converted values using the configured increment", () => {
    expect(roundConverted(10, 3_912.34, 100)).toBe(39_100);
    expect(roundConverted(10, 761.22, 0.01)).toBe(7_612.2);
  });
});

describe("sale exchange rounding", () => {
  it.each([[1, 101], [2, 202], [4, 404]])("adds the rounded unit price for %i units", (quantity, expected) => {
    const line = units(quantity);
    expect(convertUnitAmount(line.unitPrice, rate)).toBe(101);
    expect(convertLineAmount(line, rate)).toBe(expected);
    expect(convertSaleEquivalent({ total: quantity, discount: 0, lines: [line] }, rate, "item_ceil")).toBe(expected);
  });

  it("combines distinct products and weighs portions before converting", () => {
    const portion = { unitPrice: 10, quantity: 350, saleUnit: "weight" as const, subtotal: 3.5 };
    expect(convertLineAmount(portion, rate)).toBe(353);
    expect(convertSaleEquivalent({
      total: 5,
      discount: 0.5,
      lines: [units(1), units(1), portion],
    }, rate, "item_ceil")).toBe(504);
  });

  it("rounds bolívares by volume portion and carries milliliters to WhatsApp", () => {
    const line = { unitPrice: "2.3456", quantity: 500, saleUnit: "liter" as const, subtotal: 1.17 };
    const amount = convertSaleEquivalent({ total: 1.17, discount: 0, lines: [line] }, rate, "item_ceil");
    expect(amount).toBe(118);
    expect(convertLineAmount(line, rate)).toBe(amount);
    const url = new URL(invoiceWhatsappUrl({
      businessName: "Negocio", currency: "USD", customerName: "Cliente", date: "9 de diciembre",
      items: [{ name: "Jugo", quantity: line.quantity, sale_unit: line.saleUnit, subtotal: line.subtotal }],
      paymentMethod: "Efectivo", phone: "580000000000", saleNumber: 1,
      total: line.subtotal, equivalents: [{ currency: "VES", amount }],
    }));
    expect(url.searchParams.get("text")).toContain("500 ml × Jugo");
  });

  it("returns zero for a fully discounted sale", () => {
    expect(convertSaleEquivalent({ total: 0, discount: 4, lines: [units(4)] }, rate, "item_ceil")).toBe(0);
  });

  it("rounds up without adding an increment to exact decimal multiples", () => {
    expect(convertUnitAmount(0.1, { ...rate, rate: 0.2, increment: 0.01 })).toBe(0.02);
    expect(convertUnitAmount(1, { ...rate, rate: 100.00000001 })).toBe(101);
    expect(convertUnitAmount(0.01, { ...rate, rate: 100, increment: 0.25 })).toBe(1);
  });

  it("preserves the historic receipt and uses the receipt amount in WhatsApp", () => {
    const sale = { total: 2, discount: 0, lines: [units(2)] };
    const historical = convertSaleEquivalent(sale, rate, "total_nearest");
    const current = convertSaleEquivalent(sale, rate, "item_ceil");
    expect(historical).toBe(201);
    expect(current).toBe(202);
    for (const amount of [historical, current]) {
      const url = new URL(invoiceWhatsappUrl({
        businessName: "Negocio de prueba", currency: "USD", customerName: "Cliente de prueba",
        date: "7 de diciembre", items: [], paymentMethod: "Efectivo", phone: "580000000000", saleNumber: 1,
        total: sale.total, equivalents: [{ currency: "VES", amount }],
      }));
      expect(url.searchParams.get("text")).toContain(formatCurrencyAmount(amount, "VES"));
    }
  });

  it("muestra solo vuelto en USD cuando se cobra en dólares y vuelto en bolívares cuando se cobra en Efectivo Bs", () => {
    const usdText = new URL(invoiceWhatsappUrl({
      businessName: "Tienda",
      currency: "USD",
      customerName: "Ana",
      date: "10 de diciembre",
      items: [{ name: "Café", quantity: 1, subtotal: 10 }],
      paymentMethod: "Efectivo USD",
      phone: "584121234567",
      saleNumber: 12,
      total: 10,
      equivalents: [{ currency: "VES", amount: 452 }],
      cashPayments: [{ method: "Efectivo USD", received: 20, change: 10, currency: "USD" }],
    })).searchParams.get("text")!;
    expect(usdText).toContain("Efectivo USD: recibido");
    expect(usdText).toContain("vuelto USD");
    expect(usdText).not.toContain("Equivalente vuelto");

    const vesText = new URL(invoiceWhatsappUrl({
      businessName: "Tienda",
      currency: "USD",
      customerName: "Ana",
      date: "10 de diciembre",
      items: [{ name: "Café", quantity: 1, subtotal: 10 }],
      paymentMethod: "Efectivo Bs",
      phone: "584121234567",
      saleNumber: 13,
      total: 10,
      equivalents: [{ currency: "VES", amount: 452 }],
      cashPayments: [{ method: "Efectivo Bs", received: 500, change: 48, currency: "VES" }],
    })).searchParams.get("text")!;
    expect(vesText).toContain(`recibido ${formatCurrencyAmount(500, "VES")} · vuelto ${formatCurrencyAmount(48, "VES")}`);
  });
});
