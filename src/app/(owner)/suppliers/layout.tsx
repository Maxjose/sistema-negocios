import { getSuppliersContext } from "@/features/suppliers/data";

export default async function SuppliersLayout({ children }: { children: React.ReactNode }) {
  await getSuppliersContext();
  return <div className="mx-auto max-w-5xl">{children}</div>;
}
