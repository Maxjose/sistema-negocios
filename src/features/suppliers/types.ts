import type { SaleUnit } from "@/features/catalog/measurement";

export type SupplierOption = {
  id: string;
  name: string;
  is_active: boolean;
};

export type Supplier = SupplierOption & {
  contact_name: string | null;
  tax_id: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
};

export type SupplierProduct = {
  id: string;
  name: string;
  sku: string | null;
  supplier_id: string | null;
  sale_unit: SaleUnit;
  cost_price: string;
  stock_quantity: number;
  low_stock_threshold: number;
};

export type Purchase = {
  id: string;
  invoice_number: string;
  purchased_on: string;
  currency_code: string;
  total: string;
  payment_type: "cash" | "credit";
  notes: string | null;
  suppliers: { id: string; name: string };
};

export type Payable = {
  id: string;
  due_date: string;
  total: string;
  balance: string;
  purchases: Purchase;
};

export type SupplierActionState = { error?: string; success?: string };

export const supplierListSize = 25;
