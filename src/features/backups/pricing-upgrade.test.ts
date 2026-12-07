// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, type BackupData, type DatabaseSnapshot } from "./types";
import { upgradePricingSnapshot } from "./pricing-upgrade";

const current = "a".repeat(32), legacy = "b".repeat(32);
function snapshot(): DatabaseSnapshot {
  const data = Object.fromEntries(BACKUP_TABLES.map(table => [table, []])) as unknown as BackupData;
  data.businesses = [{ id: "business" }];
  data.products = [{ id: "product", cost_price: "10.00", sale_price: "19.00" }];
  return { schema: legacy, captured_at: "2026-10-09T00:00:00Z", data };
}
describe("pre-pricing backup adaptation", () => {
  it("preserves existing prices and leaves the original archive data intact", () => {
    const original = snapshot();
    const upgraded = upgradePricingSnapshot(original, current, legacy);
    expect(upgraded.schema).toBe(current);
    expect(upgraded.data.products[0]).toMatchObject({ sale_price: "19.00", pricing_mode: "fixed", markup_percent: null });
    expect(upgraded.data.businesses[0].global_markup_percent).toBeNull();
    expect(original.schema).toBe(legacy);
    expect(original.data.products[0]).not.toHaveProperty("pricing_mode");
  });
  it("rejects other schema versions and forged legacy pricing fields", () => {
    expect(() => upgradePricingSnapshot(snapshot(), current, null)).toThrow("estructura");
    expect(() => upgradePricingSnapshot({ ...snapshot(), schema: "c".repeat(32) }, current, legacy)).toThrow("estructura");
    const forged = snapshot(); forged.data.products[0].pricing_mode = "global";
    expect(() => upgradePricingSnapshot(forged, current, legacy)).toThrow("anterior");
  });
});
