import { getBusinessFeatures, getPaymentMethods, getProducts } from "@/features/catalog/data";
import { PosForm } from "@/features/sales/pos-form";
import { getSaleCustomers } from "@/features/customers/data";
import { getCurrencyDisplayConfig } from "@/features/currency/data";
import { requireBusinessMember } from "@/lib/auth/session";
import { getSellerPosData } from "@/features/team/seller-data";
import { parseCartSlot } from "@/features/sales/cart-drafts";

async function getOwnerPosData() {
  const [products, methods, features, currencyConfig] = await Promise.all([getProducts(), getPaymentMethods(), getBusinessFeatures(), getCurrencyDisplayConfig()]);
  const customers = features.enable_customers ? await getSaleCustomers() : [];
  return { products, methods, features, currencyConfig, customers };
}

export default async function NewSalePage({ searchParams }: { searchParams: Promise<{ carrito?: string }> }) {
  const [profile, params] = await Promise.all([requireBusinessMember(), searchParams]);
  const seller = profile.role === "seller";
  const pos = await (seller ? getSellerPosData() : getOwnerPosData());
  const initialSlot = parseCartSlot(params.carrito);
  const draftScope = `${profile.business_id}:${profile.id}`;
  return (
    <div>
      <p className="text-sm text-muted">Punto de venta{seller && ` · ${profile.full_name}`}</p>
      <h2 className="mt-1 text-2xl font-bold">Registrar venta</h2>
      <div className="mt-5">
        <PosForm {...pos} key={`${draftScope}:${initialSlot ?? "actual"}`} draftScope={draftScope} initialSlot={initialSlot} />
      </div>
    </div>
  );
}
