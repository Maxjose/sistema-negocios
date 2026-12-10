// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, type BackupData, type DatabaseSnapshot } from "./types";
import { upgradeTeamSnapshot } from "./team-upgrade";
const schemas = { current: "c".repeat(32), previous: "b".repeat(32), pricingLegacy: "a".repeat(32) };
function snapshot(schema=schemas.previous): DatabaseSnapshot {
  const data = Object.fromEntries(BACKUP_TABLES.map(table => [table, []])) as unknown as BackupData;
  data.profiles = [{ id: "owner", role: "owner", status: "inactive" }];
  data.products = [{ sale_price: "19.00", cost_price: "10.00" }];
  data.businesses = [{ id: "business" }];
  return { schema, captured_at: "2026-10-09T00:00:00Z", data };
}
describe("team backup adaptation", () => {
  it("preserves users, inactive status and prices without mutating the archive", () => {
    const original = snapshot();
    const result = upgradeTeamSnapshot(original, schemas);
    expect(result.data.profiles[0]).toEqual({ id: "owner", role: "owner", status: "inactive", can_discount: false, can_credit: false });
    expect(result.data.products[0].sale_price).toBe("19.00");
    expect(original.data.profiles[0]).not.toHaveProperty("can_discount");
    expect(result.schema).toBe(schemas.current);
  });
  it("adapts the known pre-pricing schema through both migrations", () => {
    const result = upgradeTeamSnapshot(snapshot(schemas.pricingLegacy), schemas);
    expect(result.data.products[0]).toMatchObject({ sale_price: "19.00", pricing_mode: "fixed", markup_percent: null });
    expect(result.data.profiles[0].can_credit).toBe(false);
  });
  it("adapts older payment methods without inventing historical change", () => {
    const original = snapshot();
    original.data.profiles[0].can_discount = true;
    original.data.profiles[0].can_credit = false;
    original.data.payment_methods = [{ name: " Efectivo " }, { name: "Transferencia" }];
    original.data.sale_payments = [{ amount: 7 }];
    const result = upgradeTeamSnapshot(original, schemas);
    expect(result.data.payment_methods.map((method) => method.is_cash)).toEqual([true, false]);
    expect(result.data.sale_payments).toEqual([{ amount: 7 }]);
    expect(result.data.profiles[0].can_discount).toBe(true);
    expect(original.data.payment_methods[0]).not.toHaveProperty("is_cash");
  });
  it("rejects unrelated fingerprints and forged permission fields", () => {
    expect(() => upgradeTeamSnapshot(snapshot("d".repeat(32)), schemas)).toThrow("compatible");
    const forged = snapshot(); forged.data.profiles[0].can_credit = true;
    expect(() => upgradeTeamSnapshot(forged, schemas)).toThrow("anterior");
  });
});

it("adapta el respaldo anterior a presentaciones sin cambiar su regla en bolívares", () => {
  const original = snapshot("d".repeat(32));
  original.data.sale_exchange_rates.push({ rounding_strategy: "item_ceil" });
  const upgraded = upgradeTeamSnapshot(original, { ...schemas, presentationPrevious: original.schema });
  expect(upgraded.schema).toBe(schemas.current);
  expect(upgraded.data.product_presentations).toEqual([]);
  expect(upgraded.data.sale_exchange_rates).toEqual([{ rounding_strategy: "item_ceil" }]);
  expect(original.schema).toBe("d".repeat(32));
});

it("restaura un respaldo anterior a proveedores con el módulo desactivado", () => {
  const original = snapshot("e".repeat(32));
  const supplierSchemas = { ...schemas, supplierPrevious: original.schema };
  for (const table of ["suppliers", "purchases", "purchase_items", "payables", "payable_payments"] as const) {
    delete original.data[table];
  }
  const upgraded = upgradeTeamSnapshot(original, supplierSchemas);
  expect(upgraded.data.businesses[0].enable_suppliers).toBe(false);
  expect(upgraded.data.products[0].supplier_id).toBeNull();
  expect(upgraded.data.suppliers).toEqual([]);
  expect(upgraded.data.payables).toEqual([]);
  expect(original.data.businesses[0]).not.toHaveProperty("enable_suppliers");
  delete upgraded.data.payable_payments;
  expect(() => upgradeTeamSnapshot(upgraded, supplierSchemas)).toThrow("Faltan datos");
  original.data.products[0].supplier_id = "forged";
  expect(() => upgradeTeamSnapshot(original, supplierSchemas)).toThrow("incompatibles");
});
