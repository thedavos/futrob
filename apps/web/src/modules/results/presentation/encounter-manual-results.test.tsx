// @vitest-environment jsdom

import { matchCenterFixtures as fx } from "@futrob/sdk/testing";
import type { ReactNode } from "react";
import type {
  CaptureManualCandidatesRequest,
  GetMatchCenterResponse,
  ManualCandidateDto,
  OfficialSelectionViewDto,
} from "@futrob/api-contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { encounterView, readyCandidates, responseAccess } from "./encounter-page.fixtures.ts";
import { EncounterRoute } from "./encounter-route.tsx";
import {
  homeCaptures,
  manualCandidate,
  manualLine,
  manualList,
  withManualReferences,
} from "./manual-results.fixtures.ts";
import { noSelection, pendingSelection } from "./official-selection.fixtures.ts";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

const ENCOUNTER = "/api/v1/organizations/org-1/encounters/encounter-1";
const MANUAL = `${ENCOUNTER}/manual-candidates`;

type Sent = { readonly path: string; readonly body: unknown };
type Role = "home" | "away" | "operator" | "reader";

/** A Match Center whose results are typed in by hand, as one role sees it. */
function serve({
  role,
  selection = noSelection(),
  list = manualList(),
  capture,
}: {
  readonly role: Role;
  readonly selection?: OfficialSelectionViewDto;
  readonly list?: ReturnType<typeof manualList>;
  readonly capture?: () => Response;
}) {
  const sent: Sent[] = [];
  let candidates: readonly ManualCandidateDto[] = list.candidates;
  const section = (side: Role) =>
    side === role
      ? { status: "ready" as const, data: selection }
      : { status: "not_applicable" as const };
  const matchCenter: GetMatchCenterResponse = {
    encounter: encounterView({
      home: { teamId: "team-home", name: "Cuervos FC", externalClub: null },
      away: { teamId: "team-away", name: "Maderas FC", externalClub: null },
    }),
    candidates:
      role === "reader" ? { status: "forbidden" } : { status: "ready", data: readyCandidates([]) },
    scheduleChanges: { status: "forbidden" },
    providerSync: null,
    access: {
      homeCanPropose: role === "home",
      awayCanPropose: role === "away",
      canApproveResults: role === "operator",
    },
    resultSource: "manual",
    manualPlayerStatsEnabled: list.playerStatsEnabled,
    teamSelections: { home: section("home"), away: section("away") },
    operatorSelection: section("operator"),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "https://web.test");
      const path = url.pathname;
      if (path === "/api/v1/authorization/effective-access/batch") return fx.accessBatch(init);
      if (path === "/api/v1/authorization/effective-access") return responseAccess(url);
      if (path === `${ENCOUNTER}/match-center`) return Response.json(matchCenter);
      if (path === MANUAL && (init?.method ?? "GET") === "GET") {
        sent.push({ path, body: null });
        return Response.json({ ...list, candidates });
      }
      sent.push({ path, body: JSON.parse(String(init?.body ?? "null")) });
      if (path === MANUAL) {
        if (capture) return capture();
        const { slots, actingTeamId } = JSON.parse(
          String(init?.body),
        ) as CaptureManualCandidatesRequest;
        const captured = slots.map(({ officialSlot, homeGoals, awayGoals, players }) =>
          manualCandidate(`typed-${officialSlot}`, officialSlot, [homeGoals, awayGoals], {
            capturedByTeamId: actingTeamId ?? null,
            players: players ?? [],
          }),
        );
        candidates = [...captured, ...candidates];
        return Response.json({ candidates: captured }, { status: 201 });
      }
      return Response.json(
        {
          code: "results.captured_slot_mismatch",
          messageKey: "errors.results.captured_slot_mismatch",
        },
        { status: 400 },
      );
    }),
  );
  return {
    commands: () => sent.filter(({ path, body }) => body !== null && path !== MANUAL),
    captures: () => sent.filter(({ path, body }) => body !== null && path === MANUAL),
    paths: () => sent.map(({ path }) => path),
  };
}

function open() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider initialLocale="es">
        <EncounterRoute
          competitionId="competition-1"
          encounterId="encounter-1"
          organizationId="org-1"
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const match = (form: HTMLElement, slot: number) =>
  within(form).getByRole("group", { name: new RegExp(`^Partido ${slot}`) });

async function typeScore(
  user: ReturnType<typeof userEvent.setup>,
  form: HTMLElement,
  slot: number,
  home: string,
  away: string,
) {
  for (const [team, goals] of [
    ["Cuervos FC", home],
    ["Maderas FC", away],
  ] as const) {
    const field = within(match(form, slot)).getByLabelText(`Goles de ${team}`);
    await user.clear(field);
    await user.type(field, goals);
  }
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Match Center with manual results", () => {
  it("lets a captain enter the score and scorers, then proposes what was saved", async () => {
    const api = serve({ role: "home" });
    const user = open();
    const form = await screen.findByRole("form", { name: "Cargar el resultado" });
    expect(document.body.textContent).not.toMatch(/\bEA\b/);

    await typeScore(user, form, 1, "2", "1");
    await typeScore(user, form, 2, "0", "0");
    await user.click(
      within(match(form, 1)).getByRole("button", { name: /Cuervos FC · 0 jugadores/ }),
    );
    await user.click(within(form).getByRole("checkbox", { name: "Ana10" }));
    await user.type(within(form).getByRole("spinbutton", { name: "Goles" }), "2");
    await user.click(within(form).getByRole("button", { name: "Guardar y revisar propuesta" }));

    const dialog = await screen.findByRole("dialog", { name: "Proponer el marcador al rival" });
    await within(dialog).findByText("Ana10: 2 goles");
    expect(api.captures()).toEqual([
      {
        path: MANUAL,
        body: {
          actingTeamId: "team-home",
          slots: [
            {
              officialSlot: 1,
              homeGoals: 2,
              awayGoals: 1,
              players: [
                {
                  playerProfileId: "player-ana",
                  teamId: "team-home",
                  goals: 2,
                  assists: 0,
                  yellowCards: 0,
                  redCards: 0,
                },
              ],
            },
            { officialSlot: 2, homeGoals: 0, awayGoals: 0 },
          ],
        },
      },
    ]);

    await user.click(within(dialog).getByRole("button", { name: "Enviar propuesta" }));
    await waitFor(() => expect(api.commands()).toHaveLength(1));
    expect(api.commands()[0]?.body).toMatchObject({
      actingTeamId: "team-home",
      selections: [
        { officialSlot: 1, providerMatchRef: { providerKey: "manual", externalId: "typed-1" } },
        { officialSlot: 2, providerMatchRef: { providerKey: "manual", externalId: "typed-2" } },
      ],
    });
    // The server's refusal reads as copy, not as a code.
    await within(dialog).findByText(
      "Cada resultado solo puede usarse en el partido para el que se cargó.",
    );
    expect(api.paths().some((path) => path.includes("provider-sync"))).toBe(false);
  });

  it("shows the rival what they confirm, and turns an edited score into an alternative", async () => {
    const baseFirst = homeCaptures[0]!;
    const candidatesWithAppearanceOnly = [
      {
        ...baseFirst,
        players: [...baseFirst.players, manualLine("player-lucia", "team-away")],
      },
      ...homeCaptures.slice(1),
    ];
    const baseList = manualList();
    const api = serve({
      role: "away",
      selection: withManualReferences(
        pendingSelection(["confirm", "reject", "propose_alternative", "open_dispute"]),
      ),
      list: manualList({
        away: {
          ...baseList.away,
          roster: [
            ...baseList.away.roster,
            { playerProfileId: "player-lucia", displayName: "Lucía" },
          ],
        },
        candidates: candidatesWithAppearanceOnly,
      }),
    });
    const user = open();

    await user.click(await screen.findByRole("button", { name: "Confirmar propuesta" }));
    const confirm = await screen.findByRole("dialog");
    within(confirm).getByText("Ana10: 2 goles · 1 amarilla");
    within(confirm).getByText("Dario7: 1 gol");
    within(confirm).getByText("Lucía: Participó");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    expect(screen.queryByRole("button", { name: "Proponer alternativa" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cargar otro marcador" }));
    const form = await screen.findByRole("form", { name: "Cargar otro marcador" });
    expect(
      within(match(form, 1)).getByLabelText<HTMLInputElement>("Goles de Cuervos FC").value,
    ).toBe("2");
    await typeScore(user, form, 2, "0", "1");
    await user.click(within(form).getByRole("button", { name: "Guardar y revisar propuesta" }));

    await screen.findByRole("dialog", { name: "Proponer otro marcador" });
    expect(api.captures()[0]?.body).toMatchObject({
      actingTeamId: "team-away",
      slots: [
        { homeGoals: 2, awayGoals: 1 },
        { homeGoals: 0, awayGoals: 1 },
      ],
    });
  });

  it("lets the organization enter a score and approve it with a reason", async () => {
    const api = serve({
      role: "operator",
      selection: noSelection(["record_administrative_result"]),
    });
    const user = open();
    await user.click(
      await screen.findByRole("button", { name: "Cargar resultado como organización" }),
    );
    const form = await screen.findByRole("form", { name: "Cargar resultado como organización" });
    await typeScore(user, form, 1, "1", "0");
    await typeScore(user, form, 2, "3", "3");
    await user.click(within(form).getByRole("button", { name: "Guardar y aprobar" }));

    const dialog = await screen.findByRole("dialog", {
      name: "Oficializar sin acuerdo de los equipos",
    });
    expect(api.captures()[0]?.body).toMatchObject({ actingTeamId: null });
    await user.type(within(dialog).getByRole("textbox"), "Acta firmada por ambos equipos.");
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(within(dialog).getByRole("button", { name: "Oficializar resultado" }));
    await waitFor(() => expect(api.commands()).toHaveLength(1));
    expect(api.commands()[0]?.body).toMatchObject({
      kind: "manual_result",
      winningTeamId: null,
      slots: [
        {
          officialSlot: 1,
          source: "provider",
          providerMatchRef: { providerKey: "manual", externalId: "typed-1" },
        },
        {
          officialSlot: 2,
          source: "provider",
          providerMatchRef: { providerKey: "manual", externalId: "typed-2" },
        },
      ],
    });
  });

  it("names the first invalid field and keeps what was typed when the API refuses", async () => {
    const api = serve({
      role: "home",
      list: manualList({ playerStatsEnabled: false }),
      capture: () =>
        Response.json(
          {
            code: "game_data.manual_capture_slot_not_started",
            messageKey: "errors.game_data.manual_capture_slot_not_started",
          },
          { status: 409 },
        ),
    });
    const user = open();
    const form = await screen.findByRole("form", { name: "Cargar el resultado" });
    const submit = within(form).getByRole("button", { name: "Guardar y revisar propuesta" });
    await typeScore(user, form, 1, "1", "0");
    await user.click(submit);
    expect(within(form).getByRole("alert").textContent).toMatch(/de 0 a 99/);
    expect(document.activeElement).toBe(
      within(match(form, 2)).getByLabelText("Goles de Cuervos FC"),
    );
    expect(api.captures()).toHaveLength(0);

    await typeScore(user, form, 2, "0", "0");
    await user.click(submit);
    await within(form).findByText(/cuando haya llegado la hora de inicio/);
    expect(
      within(match(form, 1)).getByLabelText<HTMLInputElement>("Goles de Cuervos FC").value,
    ).toBe("1");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says when entry opens instead of offering the form before the last match", async () => {
    vi.setSystemTime(new Date("2026-09-16T00:00:00.000Z"));
    serve({ role: "home" });
    open();
    await screen.findByText("Aún no puedes cargar el resultado");
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("keeps the scores from readers who are neither team nor organization", async () => {
    const api = serve({ role: "reader" });
    const user = open();
    await user.click(await screen.findByRole("button", { name: /^Marcadores/ }));
    await screen.findByText(/ven los marcadores antes de que sean oficiales/);
    expect(api.paths()).toEqual([]);
    expect(document.body.textContent).not.toMatch(/\bEA\b/);
  });

  it("exposes rival confirmation and aligns the Overview tab hint for a dual-role manual organizer+away captain (#564)", async () => {
    const awayPending = withManualReferences(
      pendingSelection(["confirm", "reject", "propose_alternative", "open_dispute"]),
    );
    const operatorDossier = withManualReferences(pendingSelection([]));
    const list = manualList({ candidates: [...homeCaptures], playerStatsEnabled: false });
    const matchCenter: GetMatchCenterResponse = {
      encounter: encounterView({
        home: { teamId: "team-home", name: "Cuervos FC", externalClub: null },
        away: { teamId: "team-away", name: "Maderas FC", externalClub: null },
      }),
      candidates: { status: "ready", data: readyCandidates([]) },
      scheduleChanges: { status: "forbidden" },
      providerSync: null,
      access: { homeCanPropose: true, awayCanPropose: true, canApproveResults: true },
      resultSource: "manual",
      manualPlayerStatsEnabled: false,
      teamSelections: {
        home: { status: "forbidden" },
        away: { status: "ready", data: awayPending },
      },
      operatorSelection: { status: "ready", data: operatorDossier },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname === "/api/v1/authorization/effective-access/batch")
          return fx.accessBatch(init);
        if (url.pathname === "/api/v1/authorization/effective-access") return responseAccess(url);
        if (url.pathname === `${ENCOUNTER}/match-center`) return Response.json(matchCenter);
        if (url.pathname === MANUAL) return Response.json(list);
        return Response.json({ code: "api.not_found" }, { status: 404 });
      }),
    );

    const user = open();
    expect(await screen.findByRole("button", { name: "Confirmar propuesta" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rechazar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Abrir disputa" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /^Expediente/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /^Marcadores/ })).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: /^Resumen/ }));
    expect(
      screen.getByText(
        /continúa en Marcadores para cargar, proponer o confirmar el resultado oficial/i,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Carga y confirmación/)).toBeNull();
  });
});
