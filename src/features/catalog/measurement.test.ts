import { describe, expect, it } from "vitest";
import { formatQuantity, lineAmount, quantityFromInput } from "./measurement";

describe("weight measurements", () => {
  it("stores whole grams without losing fractional kilograms", () => {
    expect(quantityFromInput(0.35, "weight")).toBe(350);
    expect(quantityFromInput(1.234, "weight")).toBe(1234);
    expect(quantityFromInput(350, "weight", "g")).toBe(350);
    expect(() => quantityFromInput(0.0001, "weight")).toThrow();
    expect(() => quantityFromInput(2.5, "unit")).toThrow();
    expect(() => quantityFromInput(Infinity, "weight")).toThrow();
  });
  it("rounds each portion to cents and preserves unit pricing", () => {
    expect(lineAmount(10, 350, "weight")).toBe(3.5);
    expect(lineAmount(10, 1200, "weight")).toBe(12);
    expect(lineAmount(10.05, 100, "weight")).toBe(1.01);
    expect(lineAmount(10, 2, "unit")).toBe(20);
    expect(lineAmount("0.1250", 4, "unit")).toBe(0.5);
    expect(lineAmount("1.4900", 500, "weight")).toBe(0.75);
    expect(lineAmount("1.4899", 500, "weight")).toBe(0.74);
    expect(lineAmount("999999999999.9949", 1, "unit")).toBe(999999999999.99);
  });
  it("stores and prices volume in whole milliliters", () => {
    expect(quantityFromInput(1.5, "liter")).toBe(1500);
    expect(quantityFromInput(500, "liter", "ml")).toBe(500);
    expect(() => quantityFromInput(0.0001, "liter", "L")).toThrow(/mililitros/);
    expect(lineAmount("2.3456", 500, "liter")).toBe(1.17);
    expect(formatQuantity(500, "liter")).toBe("500 ml");
    expect(formatQuantity(1500, "liter")).toBe("1,5 L");
  });
  it("labels historical quantities with their own measure", () => {
    expect(formatQuantity(350, "weight")).toBe("350 g");
    expect(formatQuantity(1500, "weight")).toBe("1,5 kg");
    expect(formatQuantity(2, "unit")).toBe("2 unid.");
  });
});
