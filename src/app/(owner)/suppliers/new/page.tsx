import Link from "next/link";
import { SupplierForm } from "@/features/suppliers/forms";
import { linkButtonClass, panelClass } from "@/features/suppliers/ui";

export default function NewSupplierPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link className={linkButtonClass} href="/suppliers">Volver a proveedores</Link>
      <h2 className="text-2xl font-bold">Nuevo proveedor</h2>
      <section className={panelClass}><SupplierForm /></section>
    </div>
  );
}
