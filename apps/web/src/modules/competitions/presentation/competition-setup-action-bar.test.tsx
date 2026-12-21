// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import userEvent from "@testing-library/user-event";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  ShellActionBarHost,
  ShellActionBarProvider,
} from "@/shared/presentation/shell/shell-action-bar.tsx";
import {
  CompetitionSetupActionBarRegistration,
  type CompetitionSetupActionBarProps,
} from "./competition-setup-action-bar.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const noop = () => undefined;

function props(
  overrides: Partial<CompetitionSetupActionBarProps> = {},
): CompetitionSetupActionBarProps {
  return {
    step: 1,
    total: 5,
    canGoBack: false,
    canContinue: true,
    canSave: true,
    saving: null,
    busy: false,
    onBack: noop,
    onSave: noop,
    onContinue: noop,
    ...overrides,
  };
}

function RegisteredBar({ value }: { readonly value: CompetitionSetupActionBarProps }) {
  return (
    <>
      <CompetitionSetupActionBarRegistration {...value} />
      <ShellActionBarHost />
    </>
  );
}

function renderBar(value: CompetitionSetupActionBarProps) {
  return render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <ShellActionBarProvider>
        <RegisteredBar value={value} />
      </ShellActionBarProvider>
    </I18nProvider>,
  );
}

describe("Competition setup action bar", () => {
  it("disables back on the first step and keeps continue available", async () => {
    renderBar(props());

    expect(await screen.findByText("Paso 1 de 5")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Anterior" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Guardar borrador" }).hasAttribute("disabled")).toBe(
      false,
    );
    expect(screen.getByRole("button", { name: "Continuar" }).hasAttribute("disabled")).toBe(false);
  });

  it("hides continue on the last step and keeps back available", async () => {
    renderBar(props({ step: 5, canGoBack: true, canContinue: false }));

    expect(await screen.findByText("Paso 5 de 5")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Anterior" }).hasAttribute("disabled")).toBe(false);
    expect(screen.queryByRole("button", { name: "Continuar" })).toBeNull();
  });

  it("offers registration beside continue on participants and beside publish on review", async () => {
    const { rerender } = renderBar(
      props({
        step: 4,
        canGoBack: true,
        registration: { label: "Abrir inscripciones", onRegistration: noop },
      }),
    );

    expect(await screen.findByRole("button", { name: "Abrir inscripciones" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Publicar competición" })).toBeNull();

    rerender(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <ShellActionBarProvider>
          <RegisteredBar
            value={props({
              step: 5,
              canGoBack: true,
              canContinue: false,
              registration: { label: "Abrir inscripciones", onRegistration: noop },
              publish: { disabled: true, label: "Publicar competición", onPublish: noop },
            })}
          />
        </ShellActionBarProvider>
      </I18nProvider>,
    );

    expect(await screen.findByRole("button", { name: "Publicar competición" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continuar" })).toBeNull();
  });

  it("keeps Continue visible and routes the compact menu to the correct commands", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(width < 48rem)",
      addEventListener: noop,
      removeEventListener: noop,
    }));
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onRegistration = vi.fn();
    const onContinue = vi.fn();
    renderBar(
      props({
        step: 4,
        canGoBack: true,
        onSave,
        onContinue,
        registration: { label: "Abrir inscripciones", onRegistration },
      }),
    );
    const more = await screen.findByRole("button", { name: "Más acciones" });
    await user.click(more);
    await user.click(await screen.findByRole("menuitem", { name: "Guardar borrador" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onRegistration).not.toHaveBeenCalled();
    await user.click(more);
    await user.click(await screen.findByRole("menuitem", { name: "Abrir inscripciones" }));
    expect(onRegistration).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("saves the draft without advancing to the next step", async () => {
    const onSave = vi.fn<() => void>();
    renderBar(props({ onSave }));

    const save = await screen.findByRole("button", { name: "Guardar borrador" });
    save.click();
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
