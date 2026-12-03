// @vitest-environment jsdom

import { createRef } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { OfficialSelectionViewDto } from "@futrob/api-contracts";
import type { AdministrativeIntent } from "@futrob/sdk";
import { I18nProvider, useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { AdministrativeEntry } from "./administrative-entry.ts";
import { encounterView } from "./encounter-page.fixtures.ts";
import { OfficialResultControls, type VoidOfficialResult } from "./official-result-controls.tsx";
import { administrativeApproval, disputeCase } from "./official-selection.fixtures.ts";
import type { Attempt, CommandOutcome } from "./selection-draft.ts";

afterEach(cleanup);

type Submit = (attempt: Attempt<AdministrativeIntent>) => Promise<CommandOutcome>;

function Controls({
  entry,
  submit,
  view,
  voidResult,
}: {
  readonly entry: AdministrativeEntry | null;
  readonly submit: Submit;
  readonly view: OfficialSelectionViewDto;
  readonly voidResult?: VoidOfficialResult;
}) {
  const { t } = useI18n();
  return (
    <OfficialResultControls
      candidates={[]}
      encounter={encounterView()}
      entry={entry}
      heading={createRef()}
      read={{
        kind: "ready",
        view,
        refreshing: false,
        refreshFailed: false,
        refresh: vi.fn(),
        submit,
      }}
      t={t}
      voidResult={voidResult}
    />
  );
}

function renderControls({
  entry = null,
  submit = vi.fn<Submit>(async () => ({ ok: true })),
  view = disputeCase(["review_dispute", "record_administrative_result"]),
  voidResult,
}: {
  readonly entry?: AdministrativeEntry | null;
  readonly submit?: Submit;
  readonly view?: OfficialSelectionViewDto;
  readonly voidResult?: VoidOfficialResult;
} = {}) {
  render(
    <I18nProvider initialLocale="es">
      <Controls entry={entry} submit={submit} view={view} voidResult={voidResult} />
    </I18nProvider>,
  );
  return submit;
}

const goals = (dialog: HTMLElement, team: string) =>
  within(dialog)
    .getAllByRole<HTMLInputElement>("spinbutton", { name: `Goles de ${team}` })
    .map((input) => input.value);

describe("Official result controls (#356)", () => {
  it("records a walkover: the winner gets 3–0 in every match, reason and confirmation are required", async () => {
    const user = userEvent.setup();
    const submit = vi.fn<Submit>(async () => ({ ok: true }));
    renderControls({ submit });

    await user.click(screen.getByRole("button", { name: "Registrar resultado administrativo" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Oficializar sin acuerdo de los equipos",
    });
    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));
    expect(within(dialog).getByRole("alert").textContent).toBe("Elige el tipo de decisión.");

    await user.click(within(dialog).getByRole("radio", { name: /^Walkover/ }));
    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));
    expect(within(dialog).getByRole("alert").textContent).toBe("Elige el equipo ganador.");

    await user.click(within(dialog).getByRole("radio", { name: "Maderas FC" }));
    expect(goals(dialog, "Cuervos FC")).toEqual(["0", "0"]);
    expect(goals(dialog, "Maderas FC")).toEqual(["3", "3"]);

    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));
    expect(within(dialog).getByText("Escribe un motivo para continuar.")).toBeTruthy();
    await user.type(within(dialog).getByLabelText("Motivo"), "Cuervos no se presentó");
    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "Confirma la decisión para continuar.",
    );
    expect(submit).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("checkbox", { name: /^Entiendo que se aplica/ }));
    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));

    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      expectedVersion: 3,
      intent: {
        kind: "record_administrative_result",
        request: {
          kind: "walkover",
          winningTeamId: "team-away",
          slots: [
            { officialSlot: 1, source: "administrative", homeGoals: 0, awayGoals: 3 },
            { officialSlot: 2, source: "administrative", homeGoals: 0, awayGoals: 3 },
          ],
          reason: "Cuervos no se presentó",
          confirmed: true,
          origin: null,
        },
      },
    });
    expect(await screen.findByText("Resultado administrativo oficializado.")).toBeTruthy();
  });

  it("opens already filled in from a sanction and explains when it no longer backs the decision", async () => {
    const user = userEvent.setup();
    const submit = vi.fn<Submit>(async () => ({
      ok: false,
      failure: "invalid",
      code: "results.administrative_origin_mismatch",
    }));
    renderControls({
      entry: {
        kind: "administrative_defeat",
        winnerTeamId: null,
        loserTeamId: "team-home",
        origin: { type: "sanction", id: "sanction-1" },
      },
      submit,
    });

    const dialog = await screen.findByRole("dialog", {
      name: "Oficializar sin acuerdo de los equipos",
    });
    expect(within(dialog).getByText("Origen: sanción de derrota administrativa")).toBeTruthy();
    expect(
      within(dialog)
        .getByRole("radio", { name: /^Derrota administrativa/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      within(dialog).getByRole("radio", { name: "Maderas FC" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(goals(dialog, "Maderas FC")).toEqual(["3", "3"]);

    await user.type(within(dialog).getByLabelText("Motivo"), "Alineación indebida");
    await user.click(within(dialog).getByRole("checkbox", { name: /^Entiendo que se aplica/ }));
    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));

    expect(submit.mock.calls[0]?.[0].intent.request.origin).toEqual({
      type: "sanction",
      id: "sanction-1",
    });
    expect(
      await within(dialog).findByText(
        "La reprogramación o sanción ya no respalda esta decisión. Revísala antes de continuar.",
      ),
    ).toBeTruthy();
  });

  it("offers neither action where the server allows neither, as on a confirmed selection", () => {
    renderControls({ view: disputeCase(["review_dispute"]) });
    expect(screen.queryByRole("button", { name: "Registrar resultado administrativo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Anular resultado" })).toBeNull();
  });

  it("voids an approved result with a reason and offers recording another one", async () => {
    const user = userEvent.setup();
    const voidResult = vi.fn<VoidOfficialResult>(async () => undefined);
    renderControls({ view: administrativeApproval(), voidResult });

    expect(screen.queryByRole("button", { name: "Registrar resultado administrativo" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Anular resultado" }));
    const dialog = await screen.findByRole("dialog", { name: "Anular el resultado oficial" });
    await user.click(within(dialog).getByRole("button", { name: "Anular resultado" }));
    expect(within(dialog).getByText("Escribe un motivo para continuar.")).toBeTruthy();
    expect(voidResult).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText("Motivo"), "Se aplicó al equipo equivocado");
    await user.click(within(dialog).getByRole("button", { name: "Anular resultado" }));

    expect(voidResult).toHaveBeenCalledWith("result-1", "Se aplicó al equipo equivocado");
    expect(
      await screen.findByText("Resultado anulado. Puedes registrar otro resultado."),
    ).toBeTruthy();
  });

  it("does not offer voiding without a way to send it", () => {
    renderControls({ view: administrativeApproval() });
    expect(screen.queryByRole("button", { name: "Anular resultado" })).toBeNull();
  });
});
