import { describe, expect, it } from "vitest";
import { formatActivityTime, getActivityDateBounds } from "./activity-time";

describe("admin activity Venezuela time", () => {
  it("shows a stored UTC timestamp in Caracas time", () => {
    expect(formatActivityTime("2026-10-09T17:06:02.651522+00:00")).toContain("13:06");
  });

  it("shows the previous local day for events before 04:00 UTC", () => {
    const result = formatActivityTime("2026-10-10T03:59:00Z");
    expect(result).toContain("9 oct");
    expect(result).toContain("23:59");
  });

  it("includes the complete local day and excludes midnight of the next day", () => {
    const { start, end } = getActivityDateBounds("2026-10-09", "2026-10-09");
    expect(start).toBe("2026-10-09T04:00:00.000Z");
    expect(end).toBe("2026-10-10T04:00:00.000Z");
    for (const [timestamp, included] of [
      ["2026-10-09T03:59:59.999Z", false],
      ["2026-10-09T04:00:00Z", true],
      ["2026-10-10T03:59:59.999Z", true],
      ["2026-10-10T04:00:00Z", false],
    ] as const) {
      expect(timestamp >= start! && new Date(timestamp) < new Date(end!)).toBe(included);
    }
  });

  it("handles year rollover and optional limits", () => {
    expect(getActivityDateBounds(undefined, "2026-12-31")).toEqual({ start: undefined, end: "2027-01-01T04:00:00.000Z" });
    expect(getActivityDateBounds()).toEqual({ start: undefined, end: undefined });
  });
});
