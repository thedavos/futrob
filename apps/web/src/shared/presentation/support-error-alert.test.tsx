// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { SupportErrorAlert } from "./support-error-alert.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SupportErrorAlert", () => {
  it("copies only the request ID and announces the result", async () => {
    const requestId = "2170e2f6-a47e-4338-83c3-27c054630800";
    const writeText = vi.fn<(value: string) => Promise<void>>(async () => undefined);
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(
      <PresentationTestProvider initialLocale="es">
        <SupportErrorAlert
          error={{ message: "No pudimos finalizar tu configuración.", requestId }}
        />
      </PresentationTestProvider>,
    );

    const trigger = screen.getByRole("button", { name: "Código de soporte", expanded: false });
    expect(screen.queryByRole("button", { name: "Copiar código de soporte" })).toBeNull();
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Copiar código de soporte" }));

    expect(writeText).toHaveBeenCalledWith(requestId);
    expect(writeText).not.toHaveBeenCalledWith(expect.stringContaining("No pudimos"));

    expect(screen.getByText("Copiado")).toBeTruthy();
    const notices = within(screen.getByRole("region", { name: "Notificaciones" }));
    expect(await notices.findByText("Código copiado")).toBeTruthy();
    expect(notices.queryByText(requestId)).toBeNull();

    writeText.mockRejectedValueOnce(new Error("Clipboard denied"));
    await user.click(screen.getByRole("button", { name: "Copiar código de soporte" }));
    expect(await notices.findByText("No se pudo copiar el código")).toBeTruthy();
    expect(notices.queryByText("Código copiado")).toBeNull();
    expect(screen.getByText(requestId)).toBeTruthy();
  });

  it("omits the support code for legacy errors", () => {
    render(
      <PresentationTestProvider initialLocale="es">
        <SupportErrorAlert error={{ message: "No pudimos buscar clubs." }} />
      </PresentationTestProvider>,
    );

    expect(screen.getByText("No pudimos buscar clubs.")).toBeTruthy();
    expect(screen.queryByText(/Código de soporte/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Copiar código de soporte" })).toBeNull();
  });

  it("announces when a rate-limited action can be retried", () => {
    render(
      <PresentationTestProvider initialLocale="es">
        <SupportErrorAlert
          error={{ message: "Alcanzaste el límite temporal.", retryAfterSeconds: 37 }}
        />
      </PresentationTestProvider>,
    );

    expect(screen.getByText("Podrás reintentar en 37 s.")).toBeTruthy();
  });

  it("localizes support code and retry copy in English when locale is en", async () => {
    const requestId = "2170e2f6-a47e-4338-83c3-27c054630800";
    const writeText = vi.fn<(value: string) => Promise<void>>(async () => undefined);
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(
      <PresentationTestProvider initialLocale="en">
        <SupportErrorAlert
          error={{ message: "Something went wrong.", requestId, retryAfterSeconds: 12 }}
        />
      </PresentationTestProvider>,
    );

    expect(screen.getByText("You can try again in 12s.")).toBeTruthy();
    const trigger = screen.getByRole("button", { name: "Support code", expanded: false });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Copy support code" }));
    expect(screen.getByText("Code copied")).toBeTruthy();
    await user.click(trigger);
    expect(screen.getByRole("button", { name: "Support code", expanded: false })).toBeTruthy();
    expect(screen.getByText("You can try again in 12s.")).toBeTruthy();
  });
});
