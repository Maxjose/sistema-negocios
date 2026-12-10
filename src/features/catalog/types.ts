export type Category = {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  display_order: number;
};

export type PaymentMethod = {
  id: string;
  name: string;
  is_cash?: boolean;
  cash_currency?: string | null;
  is_active: boolean;
  display_order: number;
};

export type CashCurrencyOption = {
  value: string;
  code: string;
  label: string;
};

export type BusinessFeatures = {
  use_stock: boolean;
  allow_discounts: boolean;
  allow_sale_notes: boolean;
  enable_customers: boolean;
  enable_credits: boolean;
  enable_suppliers: boolean;
  enable_stock_adjustments: boolean;
  enable_multicurrency: boolean;
  enable_barcode_scanner: boolean;
};

export type AccentTheme = "default" | "emerald" | "blue" | "violet" | "rose" | "amber" | "cyan";

export type ProductPresentation = {
  id: string;
  name: string;
  units_per_presentation: number;
  sale_price: string | number;
  barcode: string | null;
};

export type Product = {
  product_presentations?: ProductPresentation[];
  pricing_mode: import("@/features/pricing/types").PricingMode;
  markup_percent: number | null;
  sale_unit: import("./measurement").SaleUnit;
  id: string;
  name: string;
  sku: string | null;
  description: string | null;
  image_path: string | null;
  cost_price: string | number;
  sale_price: string | number;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
  category_id: string | null;
  supplier_id?: string | null;
  categories: { name: string } | null;
  created_at: string;
  updated_at?: string;
};

export type PosProduct = Omit<Product, "cost_price" | "pricing_mode" | "markup_percent">;
