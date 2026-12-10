import { describe, expect, it } from "vitest";
import { resolveCashPayment } from "./cash-change";

const vesRate = { currency: "VES", rate: 45.2, increment: 1 };

describe("resolveCashPayment", () => {
  it("calculates USD change and shows the bolívares equivalent of that change when multicurrency is active", () => {
    const result = resolveCashPayment({
      baseCurrency: "USD",
      methodCurrency: null,
      netCents: 1350,
      isSinglePayment: true,
      rates: [vesRate],
      saleEquivalents: [{ currency: "VES", amount: 611 }],
      rawReceived: "20",
    });

    expect(result.cashCurrency).toBe("USD");
    expect(result.isSecondaryCurrency).toBe(false);
    expect(result.due).toBe(13.5);
    expect(result.change).toBe(6.5);
    expect(result.changeEquivalents).toEqual([{ currency: "VES", amount: 294 }]);
    expect(result.valid).toBe(true);
  });

  it("uses the exact item_ceil bolívares sale total for a single Efectivo Bs payment", () => {
    const exact = resolveCashPayment({
      baseCurrency: "USD",
      methodCurrency: "VES",
      netCents: 1000,
      isSinglePayment: true,
      rates: [{ currency: "VES", rate: 45.05, increment: 1 }],
      saleEquivalents: [{ currency: "VES", amount: 453 }],
      rawReceived: "",
    });
    expect(exact.due).toBe(453);
    expect(exact.change).toBe(0);
    expect(exact.valid).toBe(true);

    const withChange = resolveCashPayment({
      baseCurrency: "USD",
      methodCurrency: "VES",
      netCents: 1000,
      isSinglePayment: true,
      rates: [vesRate],
      saleEquivalents: [{ currency: "VES", amount: 452 }],
      rawReceived: "500",
    });
    expect(withChange.due).toBe(452);
    expect(withChange.change).toBe(48);
    expect(withChange.baseChangeReference).toBe(1.06);
    expect(withChange.valid).toBe(true);
  });

  it("converts only the remaining USD portion in a combined payment with Efectivo Bs and blocks shortfalls", () => {
    const short = resolveCashPayment({
      baseCurrency: "USD",
      methodCurrency: "VES",
      netCents: 400,
      isSinglePayment: false,
      rates: [{ currency: "VES", rate: 45.05, increment: 1 }],
      saleEquivalents: [{ currency: "VES", amount: 453 }],
      rawReceived: "180",
    });
    expect(short.due).toBe(181);
    expect(short.shortfall).toBe(1);
    expect(short.valid).toBe(false);

    const covered = resolveCashPayment({
      baseCurrency: "USD",
      methodCurrency: "VES",
      netCents: 400,
      isSinglePayment: false,
      rates: [{ currency: "VES", rate: 45.05, increment: 1 }],
      saleEquivalents: [{ currency: "VES", amount: 453 }],
      rawReceived: "200",
    });
    expect(covered.due).toBe(181);
    expect(covered.change).toBe(19);
    expect(covered.valid).toBe(true);
  });

  it("marks secondary cash invalid when its exchange rate is unavailable", () => {
    const missing = resolveCashPayment({
      baseCurrency: "USD",
      methodCurrency: "VES",
      netCents: 1000,
      isSinglePayment: true,
      rates: [],
      saleEquivalents: [],
      rawReceived: "500",
    });
    expect(missing.rateAvailable).toBe(false);
    expect(missing.valid).toBe(false);
  });
});
