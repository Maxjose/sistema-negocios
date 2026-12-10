"use client";

import { useState, type ReactNode } from "react";
import { Search, UserRound } from "lucide-react";
import type { Customer } from "./types";

type CustomerEntry = Pick<Customer, "id" | "name" | "phone"> & { row: ReactNode };

function normalizeName(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
}

export function CustomerSearchList({ entries }: { entries: CustomerEntry[] }) {
  const [search, setSearch] = useState("");
  const query = search.trim();
  const nameQuery = normalizeName(query);
  const phoneQuery = /^[+\d\s().-]+$/.test(query) ? query.replace(/\D/g, "") : "";
  const localPhoneQuery = !query.startsWith("+") ? phoneQuery.replace(/^0+/, "") : "";

  const matches = entries.filter(({ name, phone }) => {
    const digits = phone?.replace(/\D/g, "") ?? "";
    return normalizeName(name).includes(nameQuery)
      || (phoneQuery !== "" && digits.includes(phoneQuery))
      || (localPhoneQuery !== "" && localPhoneQuery !== phoneQuery && digits.includes(localPhoneQuery));
  });

  return (
    <section className="mt-6 overflow-hidden rounded-2xl border bg-surface">
      <div className="space-y-3 border-b px-5 py-4">
        <label className="relative block sm:max-w-md">
          <span className="sr-only">Buscar clientes por nombre o teléfono</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            className="h-11 w-full rounded-xl border bg-surface pl-9 pr-3"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nombre o teléfono"
            type="search"
            value={search}
          />
        </label>
        <h3 aria-live="polite" className="font-bold">
          {matches.length} {matches.length === 1 ? "cliente" : "clientes"}
        </h3>
      </div>
      {matches.length > 0 ? (
        <div className="divide-y">{matches.map(({ id, row }) => <div key={id}>{row}</div>)}</div>
      ) : (
        <div className="grid place-items-center gap-2 px-5 py-14 text-center">
          <UserRound aria-hidden="true" className="size-9 text-muted" />
          <p className="font-semibold">
            {entries.length === 0 ? "Todavía no hay clientes" : "No se encontraron clientes"}
          </p>
        </div>
      )}
    </section>
  );
}
