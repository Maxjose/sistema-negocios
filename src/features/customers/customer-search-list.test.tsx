import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CustomerSearchList } from "./customer-search-list";

afterEach(cleanup);

describe("CustomerSearchList", () => {
  it("filters by partial name and formatted phone, and restores the list when cleared", () => {
    render(<CustomerSearchList entries={[
      { id: "1", name: "José Pérez", phone: "+58 412-5551234", row: <article>José Pérez</article> },
      { id: "2", name: "Ana Díaz", phone: null, row: <article>Ana Díaz</article> },
    ]} />);
    const search = screen.getByRole("searchbox");

    fireEvent.change(search, { target: { value: "  JOSE   PE  " } });
    expect(screen.getByText("José Pérez")).toBeTruthy();
    expect(screen.queryByText("Ana Díaz")).toBeNull();

    fireEvent.change(search, { target: { value: "0412-5551234" } });
    expect(screen.getByText("José Pérez")).toBeTruthy();
    expect(screen.queryByText("Ana Díaz")).toBeNull();

    fireEvent.change(search, { target: { value: "+58 (412) 555" } });
    expect(screen.getByText("José Pérez")).toBeTruthy();
    expect(screen.queryByText("Ana Díaz")).toBeNull();

    fireEvent.change(search, { target: { value: "María 412" } });
    expect(screen.getByText("No se encontraron clientes")).toBeTruthy();

    fireEvent.change(search, { target: { value: "" } });
    expect(screen.getByRole("heading", { name: "2 clientes" })).toBeTruthy();
    expect(screen.getByText("Ana Díaz")).toBeTruthy();
  });

  it("distinguishes an empty directory from a search with no matches", () => {
    render(<CustomerSearchList entries={[]} />);
    expect(screen.getByText("Todavía no hay clientes")).toBeTruthy();
  });
});
