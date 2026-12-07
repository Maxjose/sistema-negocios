import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmNoticeButton } from "./confirm-notice-button";
import { NoticeForm } from "./notice-form";
import { NotificationAlerts } from "./notification-alerts";
import { EMPTY_INBOX, type BusinessNotice } from "./types";

const mocks = vi.hoisted(() => ({ confirm: vi.fn(), save: vi.fn(), refresh: vi.fn().mockResolvedValue(undefined), push: vi.fn(), routerRefresh: vi.fn(), path: "/dashboard", inbox: { items: [], total: 0, unread_count: 0, urgent: null, important: null } as unknown }));
vi.mock("./actions", () => ({ confirmNotice: mocks.confirm, saveNotice: mocks.save }));
vi.mock("./notification-provider", () => ({ useNotifications: () => ({ inbox: mocks.inbox, scope: "shop", refresh: mocks.refresh }) }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.path, useRouter: () => ({ push: mocks.push, refresh: mocks.routerRefresh }) }));
const showDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const closeDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
const notice: BusinessNotice = { id: "00000000-0000-4000-8000-000000000001", title: "Cambio importante", message: "Lee este mensaje completo.", priority: "urgent", audience: "all", status: "published", revision: 2, created_at: "2026-10-09T12:00:00Z", published_at: "2026-10-09T12:00:00Z", expires_at: null, confirmed_at: null };

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function(this: HTMLDialogElement) { this.setAttribute("open", ""); } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function(this: HTMLDialogElement) { this.removeAttribute("open"); } });
  mocks.path = "/dashboard"; mocks.inbox = EMPTY_INBOX;
  mocks.confirm.mockResolvedValue({ success: "Confirmed" });
  mocks.save.mockResolvedValue({ error: "Validation stopped for test" });
  sessionStorage.clear();
});
afterEach(() => {
  cleanup(); vi.clearAllMocks();
  if(showDescriptor) Object.defineProperty(HTMLDialogElement.prototype,"showModal",showDescriptor); else Reflect.deleteProperty(HTMLDialogElement.prototype,"showModal");
  if(closeDescriptor) Object.defineProperty(HTMLDialogElement.prototype,"close",closeDescriptor); else Reflect.deleteProperty(HTMLDialogElement.prototype,"close");
});

describe("notification interactions", () => {
  it("requires a separate confirmation and lets the owner return to reading", async () => {
    render(<ConfirmNoticeButton notice={notice} />);
    fireEvent.click(screen.getByRole("button", { name: "Marcar como leída" }));
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Confirmar lectura" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Volver a leer" }));
    expect(mocks.confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Marcar como leída" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, ya la leí" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Lectura confirmada"));
    expect(mocks.confirm).toHaveBeenCalledWith(notice.id,2);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps the confirmation open when the server rejects a stale version", async () => {
    mocks.confirm.mockResolvedValue({ error: "La notificación cambió. Recarga." });
    render(<ConfirmNoticeButton notice={notice} />);
    fireEvent.click(screen.getByRole("button", { name: "Marcar como leída" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, ya la leí" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("cambió"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("previews mass publication and submits the all-business audience without selected ids", async () => {
    const view = render(<NoticeForm businesses={[{ id: notice.id, name: "Shop One", status: "active" }]} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Título" }), { target: { value: "Aviso masivo" } });
    fireEvent.change(screen.getByRole("textbox", { name: /Mensaje/ }), { target: { value: "Información para todos." } });
    fireEvent.click(screen.getByRole("radio", { name: "Seleccionar negocios" }));
    fireEvent.click(screen.getByRole("button", { name: "Marcar todos" }));
    expect(view.container.querySelector('input[name="business_ids"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /Todos los negocios/ }));
    expect(view.container.querySelector('input[name="business_ids"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Revisar y publicar" }));
    expect(mocks.save).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Revisar notificación" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Publicar notificación" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    const data = mocks.save.mock.calls[0][1] as FormData;
    expect(data.get("audience")).toBe("all");
    expect(data.get("intent")).toBe("publish");
    expect(data.getAll("business_ids")).toEqual([]);
  });

  it("does not interrupt the sales form with urgent notifications", () => {
    mocks.path = "/sales/new";
    mocks.inbox = { ...EMPTY_INBOX, urgent: notice, unread_count: 1 };
    render(<NotificationAlerts />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("defers an urgent notice without marking it read and alerts again for a new version", () => {
    mocks.inbox = { ...EMPTY_INBOX, urgent: notice, unread_count: 1 };
    const view = render(<NotificationAlerts />);
    expect(screen.getByRole("dialog", { name: notice.title })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Leer más tarde" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.confirm).not.toHaveBeenCalled();
    mocks.inbox = { ...EMPTY_INBOX, urgent: { ...notice, revision: 3 }, unread_count: 1 };
    view.rerender(<NotificationAlerts />);
    expect(screen.getByRole("dialog", { name: notice.title })).toBeTruthy();
  });
});
