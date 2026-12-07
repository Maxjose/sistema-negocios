import { describe, expect, it } from "vitest";
import { formatProductCost } from "./measurement";
import { productCostSchema } from "./product-cost";

describe("product cost", () => {
  it.each([
    ["0", "0"],
    ["0.23", "0.23"],
    ["0.237", "0.237"],
    ["0.2375", "0.2375"],
    ["0.23750", "0.2375"],
    ["999999999999.9999", "999999999999.9999"],
    ["1e-4", "0.0001"],
  ])("normalizes %s without losing precision", (input, expected) => {
    expect(productCostSchema.parse(input)).toBe(expected);
  });

  it.each(["", "-1", "0.23751", "1e-5", "1000000000000", "Infinity", "NaN"])(
    "rejects %s",
    (input) => { expect(productCostSchema.safeParse(input).success).toBe(false); },
  );

  it("round-trips the numeric text used in CSV and the edit form", () => {
    expect(formatProductCost("0.2370")).toBe("0.237");
    expect(formatProductCost("999999999999.9999")).toBe("999999999999.9999");
    expect(formatProductCost("100.0000")).toBe("100");
  });
});
