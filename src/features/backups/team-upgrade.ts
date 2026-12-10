import { BackupError } from "./format";
import { upgradePricingSnapshot } from "./pricing-upgrade";
import { SUPPLIER_BACKUP_TABLES, type DatabaseSnapshot } from "./types";

export function upgradeTeamSnapshot(snapshot: DatabaseSnapshot, schemas: { current: string; previous: string | null; pricingLegacy: string | null; roundingPrevious?: string | null; presentationPrevious?: string | null; supplierPrevious?: string | null; cashCurrencyPrevious?: string | null }) {
  if (snapshot.schema === schemas.current) {
    if (schemas.presentationPrevious && !Array.isArray(snapshot.data.product_presentations)) {
      throw new BackupError("Faltan las presentaciones en el respaldo.");
    }
    if (schemas.supplierPrevious && SUPPLIER_BACKUP_TABLES.some((table) => !Array.isArray(snapshot.data[table]))) {
      throw new BackupError("Faltan datos de proveedores y compras en el respaldo.");
    }
    return snapshot;
  }
  const addCashCurrency = Boolean(schemas.cashCurrencyPrevious);
  if (snapshot.schema === schemas.cashCurrencyPrevious) {
    return finishUpgrade(structuredClone(snapshot), schemas.current, false, false, false, true);
  }
  const addSuppliers = Boolean(schemas.supplierPrevious);
  if (snapshot.schema === schemas.supplierPrevious) {
    return finishUpgrade(structuredClone(snapshot), schemas.current, false, false, true, addCashCurrency);
  }
  if (snapshot.schema === schemas.presentationPrevious) {
    return finishUpgrade(structuredClone(snapshot), schemas.current, true, false, addSuppliers, addCashCurrency);
  }
  if (snapshot.schema === schemas.roundingPrevious) {
    return finishUpgrade(structuredClone(snapshot), schemas.current, Boolean(schemas.presentationPrevious), true, addSuppliers, addCashCurrency);
  }
  if (!schemas.previous || snapshot.schema !== schemas.previous && snapshot.schema !== schemas.pricingLegacy) throw new BackupError("La estructura del respaldo no es compatible con esta versión.");
  const upgraded = snapshot.schema === schemas.pricingLegacy
    ? upgradePricingSnapshot(snapshot, schemas.previous, schemas.pricingLegacy) : structuredClone(snapshot);
  for (const profile of upgraded.data.profiles) {
    if (!("can_discount" in profile) && !("can_credit" in profile)) {
      profile.can_discount = false;
      profile.can_credit = false;
    } else if (snapshot.schema === schemas.pricingLegacy || typeof profile.can_discount !== "boolean" || typeof profile.can_credit !== "boolean") {
      throw new BackupError("El respaldo no corresponde a la estructura anterior del equipo.");
    }
  }
  for (const method of upgraded.data.payment_methods) {
    if ("is_cash" in method) throw new BackupError("El respaldo no corresponde a la estructura anterior de pagos.");
    method.is_cash = String(method.name).trim().toLowerCase() === "efectivo";
  }
  for (const payment of upgraded.data.sale_payments) {
    if ("cash_received" in payment || "change_given" in payment || "cash_currency" in payment) {
      throw new BackupError("El respaldo no corresponde a la estructura anterior de pagos.");
    }
  }
  return finishUpgrade(upgraded, schemas.current, Boolean(schemas.presentationPrevious), Boolean(schemas.roundingPrevious), addSuppliers, addCashCurrency);
}

function finishUpgrade(snapshot: DatabaseSnapshot, fingerprint: string, addPresentations: boolean, addRounding: boolean, addSuppliers: boolean, addCashCurrency: boolean) {
  if (addPresentations) {
    if ((snapshot.data.product_presentations?.length ?? 0) > 0) throw new BackupError("El respaldo no corresponde a la estructura anterior al uso de presentaciones.");
    snapshot.data.product_presentations = [];
    for (const item of snapshot.data.sale_items) {
      if (item.presentation_id != null || item.presentation_name != null || item.units_per_presentation != null) {
        throw new BackupError("El respaldo contiene presentaciones incompatibles con su versión.");
      }
    }
  }
  if (addRounding) {
    for (const rate of snapshot.data.sale_exchange_rates) rate.rounding_strategy = "total_nearest";
  }
  if (addSuppliers) {
    if (
      SUPPLIER_BACKUP_TABLES.some((table) => (snapshot.data[table]?.length ?? 0) > 0) ||
      snapshot.data.products.some((product) => product.supplier_id != null) ||
      snapshot.data.businesses.some((business) => business.enable_suppliers === true)
    ) {
      throw new BackupError("El respaldo contiene proveedores incompatibles con su versión.");
    }
    for (const table of SUPPLIER_BACKUP_TABLES) snapshot.data[table] = [];
    for (const business of snapshot.data.businesses) business.enable_suppliers = false;
    for (const product of snapshot.data.products) product.supplier_id = null;
  }
  if (addCashCurrency) {
    if (
      snapshot.data.payment_methods.some((method) => method.cash_currency != null) ||
      snapshot.data.sale_payments.some((payment) => payment.cash_due != null)
    ) {
      throw new BackupError("El respaldo contiene datos de efectivo incompatibles con su versión.");
    }
    for (const method of snapshot.data.payment_methods) method.cash_currency = null;
    for (const payment of snapshot.data.sale_payments) {
      payment.cash_due = payment.cash_received != null ? payment.amount : null;
    }
  }
  snapshot.schema = fingerprint;
  return snapshot;
}
