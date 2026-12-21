// @vitest-environment jsdom

import { createRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StubRouterProvider } from "@/shared/presentation/stub-router.tsx";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { CompetitionSanctionDto, OfficialSelectionViewDto } from "@futrob/api-contracts";
import type { AdministrativeIntent } from "@futrob/sdk";
import { I18nProvider, useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { AdministrativeEntry } from "./administrative-entry.ts";
import { encounterView } from "./encounter-page.fixtures.ts";
import { OfficialResultControls, type VoidOfficialResult } from "./official-result-controls.tsx";
import { administrativeApproval, disputeCase, reviewCase } from "./official-selection.fixtures.ts";
import type { Attempt, CommandOutcome } from "./selection-draft.ts";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const entryFromSanction: AdministrativeEntry = {
  kind: "administrative_defeat",
  winnerTeamId: null,
  loserTeamId: "team-home",
  origin: { type: "sanction", id: "sanction-1" },
};

const sanction: CompetitionSanctionDto = {
  id: "sanction-1",
  competitionId: "competition-1",
  targetType: "team",
  teamId: "team-home",
  teamName: "Cuervos FC",
  playerProfileId: null,
  playerName: null,
  type: "administrative_defeat",
  pointsDeducted: null,
  suspensionMatches: null,
  encounterId: "encounter-1",
  reason: "Motivo privado de la sanción",
  imposedByActorId: "organizer",
  imposedAt: "2026-09-17T03:10:00.000Z",
  requestId: "request-1",
  revocation: null,
};

function serveSanction(read: () => Response | Promise<Response>) {
  const fetch = vi.fn(read);
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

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
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SessionActorContext.Provider value="actor-1">
        <I18nProvider initialLocale="es">
          <StubRouterProvider>
            <Controls entry={entry} submit={submit} view={view} voidResult={voidResult} />
          </StubRouterProvider>
        </I18nProvider>
      </SessionActorContext.Provider>
    </QueryClientProvider>,
  );
  return submit;
}

const goals = (dialog: HTMLElement, team: string) =>
  within(dialog)
    .getAllByRole<HTMLInputElement>("spinbutton", { name: `Goles de ${team}` })
    .map((input) => input.value);

describe("Official result controls (#356)", () => {
  it("focuses only the missing score in the return match", async () => {
    const user = userEvent.setup();
    renderControls({ submit: vi.fn<Submit>() });
    await user.click(screen.getByRole("button", { name: "Registrar resultado administrativo" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Oficializar sin acuerdo de los equipos" }),
    );
    await user.click(dialog.getByRole("radio", { name: /^Resultado manual/ }));
    const scores = dialog.getAllByRole("spinbutton");
    for (const score of scores.slice(0, 3)) await user.type(score, "1");
    await user.click(dialog.getByRole("button", { name: "Oficializar resultado" }));
    expect(scores[3]).toHaveFocus();
    expect(scores[3]).toHaveAccessibleDescription(
      "Escribe un marcador entre 0 y 99 en cada partido administrativo.",
    );
    expect(scores[0]).toBeValid();
  });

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
    expect(
      within(dialog)
        .getByRole("radiogroup", {
          name: "Tipo de decisión",
          description: "Elige el tipo de decisión.",
        })
        .contains(document.activeElement),
    ).toBe(true);

    await user.click(within(dialog).getByRole("radio", { name: /^Walkover/ }));
    expect(within(dialog).queryByRole("alert")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));
    expect(within(dialog).getByRole("alert").textContent).toBe("Elige el equipo ganador.");
    expect(
      within(dialog)
        .getByRole("radiogroup", {
          name: "Equipo ganador",
          description: "Elige el equipo ganador.",
        })
        .contains(document.activeElement),
    ).toBe(true);

    await user.click(within(dialog).getByRole("radio", { name: "Maderas FC" }));
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(goals(dialog, "Cuervos FC")).toEqual(["0", "0"]);
    expect(goals(dialog, "Maderas FC")).toEqual(["3", "3"]);

    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));
    expect(within(dialog).getByText("Escribe un motivo para continuar.")).toBeTruthy();
    const reason = within(dialog).getByLabelText("Motivo");
    await user.type(reason, "  ");
    expect(within(dialog).getByText("Escribe un motivo para continuar.")).toBeTruthy();
    await user.type(reason, "Cuervos no se presentó");
    expect(within(dialog).queryByText("Escribe un motivo para continuar.")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "Confirma la decisión para continuar.",
    );
    expect(submit).not.toHaveBeenCalled();

    const confirmation = within(dialog).getByRole("checkbox", {
      name: /^Entiendo que se aplica/,
      description: "Confirma la decisión para continuar.",
    });
    expect(confirmation).toHaveFocus();
    await user.keyboard(" ");
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(submit).not.toHaveBeenCalled();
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
    let resolveCheck!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolveCheck = resolve;
    });
    const fetch = serveSanction(() => pending);
    renderControls({ entry: entryFromSanction, submit });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("Comprobando la sanción…")).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "/api/v1/organizations/org-1/competitions/competition-1/sanctions",
      expect.objectContaining({ method: "GET" }),
    );
    resolveCheck(Response.json({ sanctions: [sanction] }));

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

  it.each([
    {
      revocation: {
        actorId: "organizer",
        revokedAt: sanction.imposedAt,
        reason: "Revocada",
        requestId: "revoke-1",
      },
    },
    { id: "another-sanction" },
    { teamId: "team-away" },
    { encounterId: "another-encounter" },
    { competitionId: "another-competition" },
    { type: "warning" },
    { targetType: "player" },
  ])("rejects an inactive or mismatched sanction before opening the draft (%#)", async (change) => {
    serveSanction(() => Response.json({ sanctions: [{ ...sanction, ...change }] }));
    const submit = renderControls({ entry: entryFromSanction });
    expect(await screen.findByText(/Esta sanción no respalda/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(sanction.reason)).toBeNull();
    expect(screen.getByRole("alert")).toBe(document.activeElement);
    expect(screen.getByRole("link", { name: "Ver sanciones" }).getAttribute("href")).toBe(
      "/orgs/org-1/competitions/competition-1/sanctions",
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it.each([
    [403, "api.forbidden", "No tienes permiso para ver las sanciones de esta competición."],
    [404, "competitions.not_found", "No encontramos esta competición en la organización."],
  ] as const)(
    "explains a %i without exposing the linked sanction or draft",
    async (status, code, message) => {
      serveSanction(() => Response.json({ code, messageKey: `errors.${code}` }, { status }));
      const submit = renderControls({ entry: entryFromSanction });
      expect(await screen.findByText(message)).toBeTruthy();
      expect(screen.getByRole("alert")).toBe(document.activeElement);
      expect(screen.queryByRole("link", { name: "Ver sanciones" })).toBeNull();
      expect(screen.queryByText(sanction.reason)).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(submit).not.toHaveBeenCalled();
    },
  );

  it("allows retry after a failed check and opens only after validation", async () => {
    const fetch = serveSanction(() => Response.json({ sanctions: [sanction] }));
    fetch.mockResolvedValueOnce(
      Response.json(
        { code: "api.unavailable", messageKey: "errors.api.unavailable" },
        { status: 503 },
      ),
    );
    renderControls({ entry: entryFromSanction });
    expect(await screen.findByText("No pudimos cargar las sanciones.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not read sanctions or open a draft when recording is unavailable", () => {
    const fetch = serveSanction(() => Response.json({ sanctions: [sanction] }));
    renderControls({
      entry: entryFromSanction,
      view: administrativeApproval(),
      voidResult: vi.fn(),
    });
    expect(screen.getByRole("button", { name: "Anular resultado" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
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
    expect(within(dialog).queryByText("Escribe un motivo para continuar.")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Anular resultado" }));

    expect(voidResult).toHaveBeenCalledWith("result-1", "Se aplicó al equipo equivocado");
    expect(
      await screen.findByText("Resultado anulado. Puedes registrar otro resultado."),
    ).toBeTruthy();
  });

  it("announces only the current decision across corrections, annulments and external updates", async () => {
    const user = userEvent.setup();
    const submit = vi.fn<Submit>(async () => ({ ok: true }));
    const voidResult = vi.fn<VoidOfficialResult>(async () => undefined);
    const controls = (view: OfficialSelectionViewDto) => (
      <I18nProvider initialLocale="es">
        <Controls entry={null} submit={submit} view={view} voidResult={voidResult} />
      </I18nProvider>
    );
    const { rerender } = render(
      controls(reviewCase({ allowedActions: ["record_administrative_result"] })),
    );
    const approved = administrativeApproval();
    const voided: OfficialSelectionViewDto = {
      ...approved,
      selection: { ...approved.selection!, version: 6, status: "voided" },
      approvedResultId: null,
      allowedActions: ["record_administrative_result"],
    };
    const recorded = "Resultado administrativo oficializado.";
    const annulled = "Resultado anulado. Puedes registrar otro resultado.";

    async function record(winner: string) {
      await user.click(screen.getByRole("button", { name: "Registrar resultado administrativo" }));
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("radio", { name: /^Walkover/ }));
      await user.click(dialog.getByRole("radio", { name: winner }));
      await user.type(dialog.getByLabelText("Motivo"), "Incomparecencia");
      await user.click(dialog.getByRole("checkbox", { name: /^Entiendo que se aplica/ }));
      await user.click(dialog.getByRole("button", { name: "Oficializar resultado" }));
    }

    await record("Maderas FC");
    rerender(controls(approved));
    expect(screen.getByRole("status").textContent).toBe(recorded);
    await user.click(screen.getByRole("button", { name: "Anular resultado" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Motivo"), "Equipo equivocado");
    await user.click(dialog.getByRole("button", { name: "Anular resultado" }));
    rerender(controls(voided));
    expect(screen.getByRole("status").textContent).toBe(annulled);

    const corrected = {
      ...approved,
      selection: { ...approved.selection!, version: 7 },
      approvedResultId: "result-2",
    };
    rerender(controls(corrected));
    expect(screen.getByRole("status").textContent).toBe("");
    rerender(controls({ ...voided, selection: { ...voided.selection!, version: 8 } }));
    await record("Cuervos FC");
    rerender(
      controls({
        ...corrected,
        selection: { ...corrected.selection, version: 9 },
        approvedResultId: "result-3",
      }),
    );
    expect(screen.getByRole("status").textContent).toBe(recorded);
    rerender(
      controls({
        ...corrected,
        selection: { ...corrected.selection, version: 11 },
        approvedResultId: "result-4",
      }),
    );
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("does not offer voiding without a way to send it", () => {
    renderControls({ view: administrativeApproval() });
    expect(screen.queryByRole("button", { name: "Anular resultado" })).toBeNull();
  });
});
