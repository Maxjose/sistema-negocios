import { BackupError } from "./format";
import type { DatabaseSnapshot } from "./types";

// Only the exact schema captured by the pricing migration is eligible. An
// unrelated schema mismatch must keep failing rather than silently losing data.
export function upgradePricingSnapshot(snapshot: DatabaseSnapshot, current: string, legacy: string | null): DatabaseSnapshot {
  if (snapshot.schema === current) return snapshot;
  if (!legacy || snapshot.schema !== legacy) throw new BackupError("La estructura de la base de datos cambió. Este respaldo requiere una adaptación antes de restaurarlo.");
  const upgraded = structuredClone(snapshot);
  for (const business of upgraded.data.businesses) {
    if ("global_markup_percent" in business) throw new BackupError("El respaldo no corresponde a la estructura anterior de precios.");
    business.global_markup_percent = null;
  }
  for (const product of upgraded.data.products) {
    if ("pricing_mode" in product || "markup_percent" in product) throw new BackupError("El respaldo no corresponde a la estructura anterior de precios.");
    product.pricing_mode = "fixed";
    product.markup_percent = null;
  }
  upgraded.schema = current;
  return upgraded;
}
