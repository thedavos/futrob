// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CompetitionsClientError } from "../competitions-browser-client.ts";
import {
  CompetitionLifecycleCard,
  LifecycleConfirmDialog,
  type ConfirmedAction,
  type CompetitionLifecycleControl,
} from "./competition-lifecycle-card.tsx";

afterEach(() => {
  cleanup();
});

/** The dialog's submit button, which repeats the trigger's label. */
async function confirmButton(name: string): Promise<HTMLElement> {
  const dialog = await screen.findByRole("alertdialog");
  const button = [...dialog.querySelectorAll("button")].find((node) => node.textContent === name);
  if (!button) throw new Error(`No ${name} button in the dialog`);
  return button;
}

function renderCard(overrides: Partial<CompetitionLifecycleControl> = {}) {
  const run = vi.fn<CompetitionLifecycleControl["run"]>(async () => undefined);
  const control: CompetitionLifecycleControl = {
    name: "Liga Nocturna",
    status: "published",
    unofficialEncounters: 0,
    pending: false,
    run,
    ...overrides,
  };
  function Harness() {
    const [action, setAction] = useState<ConfirmedAction | null>(null);
    return (
      <>
        <CompetitionLifecycleCard control={control} onConfirm={setAction} />
        <LifecycleConfirmDialog action={action} control={control} onClose={() => setAction(null)} />
      </>
    );
  }
  render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <Harness />
    </I18nProvider>,
  );
  return { run };
}

describe("CompetitionLifecycleCard", () => {
  it.each([
    ["draft", ["Eliminar borrador"]],
    ["registration", []],
    ["published", ["Pausar", "Finalizar"]],
    ["paused", ["Reanudar", "Finalizar"]],
    ["finished", ["Archivar"]],
    ["archived", []],
  ] as const)("offers the commands a %s competition allows", async (status, labels) => {
    renderCard({ status });

    await screen.findByText("Ciclo de vida");
    expect(screen.queryAllByRole("button").map((button) => button.textContent)).toEqual(labels);
  });

  it("confirms finishing with the unofficial encounters and the reason", async () => {
    const { run } = renderCard({ status: "paused", unofficialEncounters: 2 });

    fireEvent.click(await screen.findByRole("button", { name: "Finalizar" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Quedan 2 enfrentamientos sin resultado oficial");
    expect(dialog.textContent).toContain("Liga Nocturna");
    expect(dialog.textContent).toContain("Se liberará un cupo en tu plan");
    expect(dialog.textContent).toContain("No podrás reanudar");
    fireEvent.change(screen.getByLabelText("Motivo (opcional)"), {
      target: { value: "  Temporada cancelada " },
    });
    fireEvent.click(await confirmButton("Finalizar"));

    await waitFor(() =>
      expect(run).toHaveBeenCalledWith({
        action: "finish",
        confirmUnofficialEncounters: true,
        reason: "Temporada cancelada",
      }),
    );
  });

  it("shows the server's count before finishing when the overview could not count", async () => {
    const run = vi.fn<CompetitionLifecycleControl["run"]>(async (command) => {
      if (command.action === "finish" && !command.confirmUnofficialEncounters)
        throw new CompetitionsClientError(
          409,
          "competitions.finish_confirmation_required",
          undefined,
          { unofficialEncounters: 3 },
        );
    });
    renderCard({ status: "published", unofficialEncounters: null, run });

    fireEvent.click(await screen.findByRole("button", { name: "Finalizar" }));
    fireEvent.click(await confirmButton("Finalizar"));

    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() =>
      expect(dialog.textContent).toContain("Quedan 3 enfrentamientos sin resultado oficial"),
    );
    expect(run).toHaveBeenLastCalledWith({
      action: "finish",
      confirmUnofficialEncounters: false,
      reason: null,
    });
    fireEvent.click(await confirmButton("Finalizar"));

    await waitFor(() =>
      expect(run).toHaveBeenLastCalledWith({
        action: "finish",
        confirmUnofficialEncounters: true,
        reason: null,
      }),
    );
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("explains the plan slot before pausing", async () => {
    const { run } = renderCard({ status: "published" });

    fireEvent.click(await screen.findByRole("button", { name: "Pausar" }));
    expect((await screen.findByRole("alertdialog")).textContent).toContain(
      "Seguirá ocupando un cupo en tu plan",
    );
    fireEvent.click(await confirmButton("Pausar"));

    await waitFor(() => expect(run).toHaveBeenCalledWith({ action: "pause" }));
  });

  it("keeps the dialog open with the server's reason when a command fails", async () => {
    const run = vi.fn<CompetitionLifecycleControl["run"]>(async () => {
      throw new CompetitionsClientError(409, "competitions.transition_not_allowed");
    });
    renderCard({ status: "draft", run });

    fireEvent.click(await screen.findByRole("button", { name: "Eliminar borrador" }));
    fireEvent.click(await confirmButton("Eliminar borrador"));

    expect(await screen.findByText(/La competición ya cambió de estado/)).toBeTruthy();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("resumes a paused competition without a confirmation", async () => {
    const { run } = renderCard({ status: "paused" });

    fireEvent.click(await screen.findByRole("button", { name: "Reanudar" }));

    await waitFor(() => expect(run).toHaveBeenCalledWith({ action: "resume" }));
  });
});
