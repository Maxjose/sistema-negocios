import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallButton } from "./install-button";
import { InstallProvider } from "./install-provider";

const showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
const close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");

beforeEach(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: showModal });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: close });
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Chrome Windows");
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks();
  if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", originalShowModal);
  else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, "close", originalClose);
  else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
  Reflect.deleteProperty(navigator, "maxTouchPoints");
});

function browserPrompt(outcome: "accepted" | "dismissed" = "dismissed") {
  const event = new Event("beforeinstallprompt", { cancelable: true });
  const prompt = vi.fn().mockResolvedValue(undefined);
  Object.assign(event, { prompt, userChoice: Promise.resolve({ outcome }) });
  act(() => { window.dispatchEvent(event); });
  return { event, prompt };
}

describe("app installation", () => {
  it("retains an early browser prompt across navigation and uses it once", async () => {
    const view = render(<InstallProvider><span>Login</span></InstallProvider>);
    const { event, prompt } = browserPrompt();
    expect(event.defaultPrevented).toBe(true);
    view.rerender(<InstallProvider><InstallButton /></InstallProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Instalar aplicación" }));
    expect(prompt).toHaveBeenCalledTimes(1);
    await waitFor(() => expect((screen.getByRole("button", { name: "Instalar aplicación" }) as HTMLButtonElement).disabled).toBe(false));
    expect(showModal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Instalar aplicación" }));
    await waitFor(() => expect(showModal).toHaveBeenCalledTimes(1));
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it("shows brief iPhone instructions without requesting a native prompt", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone Safari");
    render(<InstallProvider><InstallButton /></InstallProvider>);
    const { prompt } = browserPrompt();
    fireEvent.click(screen.getByRole("button", { name: "Instalar aplicación" }));
    expect(prompt).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Instalar Monii App" })).toBeTruthy();
    expect(screen.getByText("Añadir a pantalla de inicio")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("recognizes an iPad using its desktop browser identity", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
    render(<InstallProvider><InstallButton /></InstallProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Instalar aplicación" }));
    expect(screen.getByText("Añadir a pantalla de inicio")).toBeTruthy();
    Reflect.deleteProperty(navigator, "maxTouchPoints");
  });

  it("offers Android menu instructions when the browser prompt is unavailable", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android Chrome");
    render(<InstallProvider><InstallButton /></InstallProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Instalar aplicación" }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    expect(screen.getByText("Añadir a la pantalla de inicio")).toBeTruthy();
  });

  it("hides installation after the browser confirms it", () => {
    render(<InstallProvider><InstallButton /></InstallProvider>);
    act(() => { window.dispatchEvent(new Event("appinstalled")); });
    expect(screen.queryByRole("button", { name: "Instalar aplicación" })).toBeNull();
  });

  it("hides installation when launched as an installed app", async () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    render(<InstallProvider><InstallButton /></InstallProvider>);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Instalar aplicación" })).toBeNull());
  });
});
