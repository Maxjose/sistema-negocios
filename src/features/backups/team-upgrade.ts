import { BackupError } from "./format";
import { upgradePricingSnapshot } from "./pricing-upgrade";
import type { DatabaseSnapshot } from "./types";

export function upgradeTeamSnapshot(snapshot: DatabaseSnapshot, schemas: { current: string; previous: string | null; pricingLegacy: string | null; roundingPrevious?: string | null }) {
  if (snapshot.schema === schemas.current) return snapshot;
  if (snapshot.schema === schemas.roundingPrevious) {
    return addRoundingStrategy(structuredClone(snapshot), schemas.current);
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
  if (schemas.roundingPrevious) return addRoundingStrategy(upgraded, schemas.current);
  upgraded.schema = schemas.current;
  return upgraded;
}

function addRoundingStrategy(snapshot: DatabaseSnapshot, fingerprint: string) {
  for (const rate of snapshot.data.sale_exchange_rates) {
    rate.rounding_strategy = "total_nearest";
  }
  snapshot.schema = fingerprint;
  return snapshot;
}
