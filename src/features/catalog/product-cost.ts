import { z } from "zod";
import { normalizeProductPrice } from "@/lib/decimal";

function productPriceSchema(field: string) {
  return z.string().trim().transform((value, context) => {
    // Keep the decimal text until PostgreSQL stores it as NUMERIC.
    const price = normalizeProductPrice(value);
    if (price !== null) return price;
    context.addIssue({ code: "custom", message: `Introduce un ${field} positivo o cero con hasta 4 decimales.` });
    return z.NEVER;
  });
}

export const productCostSchema = productPriceSchema("costo");
export const salePriceSchema = productPriceSchema("precio de venta");
