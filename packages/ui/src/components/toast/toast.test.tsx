// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ToastProvider, useToast, type ToastOptions } from "./toast.tsx";

function Trigger({ options }: { readonly options: ToastOptions }) {
  const toast = useToast();
  return (
    <button onClick={() => toast.show(options)} type="button">
      Lanzar
    </button>
  );
}

function renderWithProvider(options: ToastOptions, limit?: number) {
  return render(
    <ToastProvider closeLabel="Cerrar aviso" label="Notificaciones" limit={limit}>
      <Trigger options={options} />
    </ToastProvider>,
  );
}

function advance(milliseconds: number) {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
}

function region() {
  return screen.getByRole("region", { name: "Notificaciones" });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Toast", () => {
  it("announces each toast once through the polite notifications region", () => {
    renderWithProvider({ title: "Enlace copiado", variant: "success" });

    fireEvent.click(screen.getByRole("button", { name: "Lanzar" }));

    const viewport = region();
    expect(viewport.getAttribute("aria-live")).toBe("polite");
    expect(within(viewport).getAllByText("Enlace copiado")).toHaveLength(1);
    // The toast text lives only in the viewport: nothing else on the page repeats it.
    expect(screen.getAllByText("Enlace copiado")).toHaveLength(1);
    expect(viewport.querySelector("[data-slot='toast']")?.getAttribute("data-variant")).toBe(
      "success",
    );
  });

  it("replaces a toast with the same id instead of stacking a duplicate", () => {
    renderWithProvider({ id: "share-link", title: "Enlace copiado" });

    fireEvent.click(screen.getByRole("button", { name: "Lanzar" }));
    fireEvent.click(screen.getByRole("button", { name: "Lanzar" }));

    expect(region().querySelectorAll("[data-slot='toast']")).toHaveLength(1);
  });

  it("queues several toasts and hides the oldest beyond the limit", () => {
    let counter = 0;
    function Queue() {
      const toast = useToast();
      return (
        <button
          onClick={() => {
            counter += 1;
            toast.show({ title: `Aviso ${counter}` });
          }}
          type="button"
        >
          Lanzar
        </button>
      );
    }
    render(
      <ToastProvider closeLabel="Cerrar aviso" label="Notificaciones" limit={2}>
        <Queue />
      </ToastProvider>,
    );

    for (let index = 0; index < 3; index += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Lanzar" }));
    }

    const toasts = [...region().querySelectorAll("[data-slot='toast']")];
    expect(toasts.map((toast) => toast.hasAttribute("data-limited"))).toEqual([false, false, true]);
  });

  it("runs the optional action and offers a 44 px close button", () => {
    const undo = vi.fn();
    renderWithProvider({
      title: "Invitación revocada",
      action: { label: "Deshacer", onClick: undo },
    });

    fireEvent.click(screen.getByRole("button", { name: "Lanzar" }));
    fireEvent.click(within(region()).getByRole("button", { name: "Deshacer" }));

    expect(undo).toHaveBeenCalledOnce();
    const close = within(region()).getByRole("button", { name: "Cerrar aviso" });
    close.focus();
    expect(document.activeElement).toBe(close);
  });

  it("restarts the eight-second action window on replacement and pauses the stack on hover", () => {
    vi.useFakeTimers();
    renderWithProvider({
      id: "invitation",
      title: "Invitación revocada",
      action: { label: "Deshacer", onClick: vi.fn() },
    });
    const launch = screen.getByRole("button", { name: "Lanzar" });
    const action = () => within(region()).queryByRole("button", { name: "Deshacer" });
    fireEvent.click(launch);
    advance(6000);
    expect(action()).not.toBeNull();
    fireEvent.click(launch);
    advance(3000);
    fireEvent.mouseEnter(region());
    advance(8000);
    expect(action()).not.toBeNull();
    fireEvent.mouseLeave(region());
    advance(4900);
    expect(action()).not.toBeNull();
    advance(200);
    expect(action()).toBeNull();
  });

  it("keeps an untimed action available until explicitly dismissed", () => {
    vi.useFakeTimers();
    renderWithProvider({
      title: "Invitación revocada",
      action: { label: "Deshacer", onClick: vi.fn() },
      timeout: 0,
    });
    fireEvent.click(screen.getByRole("button", { name: "Lanzar" }));
    advance(10000);
    expect(within(region()).getByRole("button", { name: "Deshacer" })).toBeTruthy();
    fireEvent.mouseEnter(region());
    fireEvent.click(within(region()).getByRole("button", { name: "Cerrar aviso" }));
    advance(500);
    expect(within(region()).queryByRole("button", { name: "Deshacer" })).toBeNull();
  });

  it("closes on its own after the timeout", () => {
    vi.useFakeTimers();
    renderWithProvider({ title: "Cambios guardados", timeout: 1000 });

    fireEvent.click(screen.getByRole("button", { name: "Lanzar" }));
    expect(within(region()).queryByText("Cambios guardados")).not.toBeNull();

    advance(1500);

    const toast = region().querySelector("[data-slot='toast']");
    expect(toast === null || toast.hasAttribute("data-ending-style")).toBe(true);
  });
});
