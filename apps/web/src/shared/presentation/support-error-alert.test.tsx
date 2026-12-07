// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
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
      <I18nProvider initialLocale="es">
        <SupportErrorAlert
          error={{ message: "No pudimos finalizar tu configuración.", requestId }}
        />
      </I18nProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Copiar código de soporte" }));

    expect(writeText).toHaveBeenCalledWith(requestId);
    expect(writeText).not.toHaveBeenCalledWith(expect.stringContaining("No pudimos"));
    expect(screen.getByText("Copiar código")).toBeTruthy();
    expect(screen.getByText("Copiado")).toBeTruthy();
    expect(screen.getByText("Código copiado")).toBeTruthy();
  });

  it("omits the support code for legacy errors", () => {
    render(
      <I18nProvider initialLocale="es">
        <SupportErrorAlert error={{ message: "No pudimos buscar clubs." }} />
      </I18nProvider>,
    );

    expect(screen.getByText("No pudimos buscar clubs.")).toBeTruthy();
    expect(screen.queryByText(/Código de soporte/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Copiar código de soporte" })).toBeNull();
  });

  it("announces when a rate-limited action can be retried", () => {
    render(
      <I18nProvider initialLocale="es">
        <SupportErrorAlert
          error={{ message: "Alcanzaste el límite temporal.", retryAfterSeconds: 37 }}
        />
      </I18nProvider>,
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
      <I18nProvider initialLocale="en">
        <SupportErrorAlert
          error={{ message: "Something went wrong.", requestId, retryAfterSeconds: 12 }}
        />
      </I18nProvider>,
    );

    expect(screen.getByText("You can try again in 12s.")).toBeTruthy();
    expect(screen.getByText(/Support code:/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copy support code" }));
    expect(screen.getByText("Code copied")).toBeTruthy();
  });
});
