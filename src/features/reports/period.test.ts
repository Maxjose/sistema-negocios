import { describe, expect, it } from "vitest";
import { resolvePeriod, resolveSalesPeriod, salesPeriodUtcBounds } from "./period";

describe("resolvePeriod", () => {
  const now = new Date("2026-09-01T04:30:00Z");

  it("compares today with yesterday in the business time zone", () => {
    expect(resolvePeriod({}, { defaultPeriod: "today", timeZone: "America/Bogota", now })).toEqual({
      period: "today", from: "2026-08-31", to: "2026-08-31",
      previousFrom: "2026-08-30", previousTo: "2026-08-30",
    });
  });

  it("keeps the monthly default for reports", () => {
    expect(resolvePeriod({}, { now })).toMatchObject({
      period: "month", from: "2026-09-01", to: "2026-09-01",
    });
  });
});

describe("resolveSalesPeriod", () => {
  const now = new Date("2026-09-14T15:00:00Z");
  it("resolves the current week from Monday", () => {
    expect(resolveSalesPeriod({ period: "week" }, "America/Caracas", now)).toEqual({
      period: "week", from: "2026-09-14", to: "2026-09-14",
    });
  });
  it("normalizes an inverted custom range", () => {
    expect(resolveSalesPeriod({ period: "custom", from: "2026-09-14", to: "2026-09-10" }, "America/Bogota", now)).toEqual({
      period: "custom", from: "2026-09-10", to: "2026-09-14",
    });
  });
});

describe("salesPeriodUtcBounds", () => {
  it("converts Caracas calendar days to an exclusive UTC range", () => {
    expect(salesPeriodUtcBounds("2026-09-14", "2026-09-14", "America/Caracas")).toEqual({
      from: "2026-09-14T04:00:00.000Z", until: "2026-09-15T04:00:00.000Z",
    });
  });
});
