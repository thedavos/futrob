import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  captureManualCandidatesRequestSchema,
  type EncounterViewDto,
  type GetMatchCenterResponse,
  type ListManualCandidatesResponse,
  type ManualCandidateDto,
  type OfficialSelectionViewDto,
} from "@futrob/api-contracts";
import { matchCenterFixtures as fx } from "@futrob/sdk/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { clearSession, saveSession } from "@/modules/identity/session-store";
import { matchCenterCopy } from "./match-center-copy";
import { mockAppState } from "../../../test/app-state";
import { installFakeApi } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";

const ROUTE = "/orgs/org-1/competitions/competition-1/encounters/encounter-1";
const ENCOUNTER = "/organizations/org-1/encounters/encounter-1";
const MANUAL = `${ENCOUNTER}/manual-candidates`;
const SELECTION = `${ENCOUNTER}/official-selection`;
const START = "2026-09-17T01:00:00.000Z";

const json = (data: unknown) => () => Response.json(data);
const refusal = (status: number, code: string) => () =>
  Response.json(
    { code, messageKey: `errors.${code}`, requestId: "8ef98de4-a8ab-4e88-a864-b36857421667" },
    { status },
  );
const home = { teamId: "team-home", name: "Cuervos FC" };
const away = { teamId: "team-away", name: "Maderas FC" };

function typed(
  externalId: string,
  officialSlot: 1 | 2,
  homeGoals: number,
  awayGoals: number,
  by: string | null = "team-home",
  players: ManualCandidateDto["players"] = [],
): ManualCandidateDto {
  return {
    reference: { providerKey: "manual", externalId },
    officialSlot,
    home: { ...home, goals: homeGoals },
    away: { ...away, goals: awayGoals },
    players,
    occurredAt: START,
    capturedByActorId: "actor-1",
    capturedByTeamId: by,
    capturedAt: "2026-09-17T02:00:00.000Z",
  };
}

/** The persisted fixtures name EA matches; a manual competition references typed-in scores. */
function manualSelection(selection: OfficialSelectionViewDto, count: 1 | 2) {
  return {
    ...selection,
    proposals: selection.proposals.map((proposal) => ({
      ...proposal,
      slots: proposal.slots.slice(0, count).map((slot) => ({
        ...slot,
        providerMatchRef: { ...slot.providerMatchRef, providerKey: "manual" as const },
      })),
    })),
  } satisfies OfficialSelectionViewDto;
}

function manualApi({
  as,
  slots = 1,
  playerStatsEnabled = false,
  selection = fx.noSelection(),
  candidates = [],
  start = START,
  homeRoster = [
    { playerProfileId: "p-ana", displayName: "Ana" },
    { playerProfileId: "p-none", displayName: null },
  ],
}: {
  readonly as: "home" | "away" | "operator" | "reader";
  readonly slots?: 1 | 2;
  readonly playerStatsEnabled?: boolean;
  readonly selection?: OfficialSelectionViewDto;
  readonly candidates?: readonly ManualCandidateDto[];
  readonly start?: string;
  readonly homeRoster?: ListManualCandidatesResponse["home"]["roster"];
}) {
  const state = { selection: manualSelection(selection, slots), candidates: [...candidates] };
  const sent: { path: string; body: unknown }[] = [];
  const officialMatches = ([1, 2] as const)
    .slice(0, slots)
    .map((officialSlot) => ({ officialSlot, scheduledStartAt: start }));
  const view: EncounterViewDto = {
    encounterId: "encounter-1",
    competition: {
      id: "competition-1",
      organizationId: "org-1",
      name: "Liga Futrob",
      timeZone: "America/Lima",
    },
    round: null,
    scheduledStartAt: start,
    officialMatchCount: slots,
    home: { ...home, externalClub: null },
    away: { ...away, externalClub: null },
    resolutionMode: slots === 2 ? "aggregate_score" : "independent_matches",
    officialMatches,
    score: null,
    administrativeDecision: null,
    officialSlotSources: [],
  };
  const section = (visible: boolean) =>
    visible
      ? ({ status: "ready", data: state.selection } as const)
      : ({ status: "not_applicable" } as const);
  const command =
    (path: string, after: () => OfficialSelectionViewDto | Response) =>
    (_url: URL, init?: RequestInit) => {
      sent.push({ path, body: JSON.parse(String(init?.body)) as unknown });
      const next = after();
      if (next instanceof Response) return next;
      state.selection = manualSelection(next, slots);
      return Response.json(fx.commandResponse(state.selection));
    };
  const api = installFakeApi({
    "/identity/onboarding": json({
      completed: true,
      completedAt: START,
      version: 1,
      path: "player",
      currentStep: null,
    }),
    "/identity/account/deletion": json({ deletion: { status: "active" }, blockers: [] }),
    "/organizations/post-auth-destination": json({
      destination: { kind: "personal" },
      memberships: [],
    }),
    "/authorization/effective-access/batch": (_url, init) => fx.accessBatch(init),
    "/authorization/effective-access": (url) =>
      Response.json({
        actorId: "actor-1",
        scope: { organizationId: "org-1" },
        roles: [],
        permissions: [
          {
            permission: url.searchParams.get("permissions") ?? "",
            allowed: true,
            decidedAt: "organization",
          },
        ],
      }),
    [`${ENCOUNTER}/match-center`]: () =>
      Response.json({
        encounter: view,
        // The API lists no EA matches for a manual competition; a stray one must not show.
        candidates: {
          status: "ready",
          data: { status: "clubs_not_connected", sides: ["home", "away"] },
        },
        scheduleChanges: { status: "forbidden" },
        providerSync: { state: "idle" },
        resultSource: "manual",
        manualPlayerStatsEnabled: playerStatsEnabled,
        access: {
          homeCanPropose: as === "home",
          awayCanPropose: as === "away",
          canApproveResults: as === "operator",
        },
        teamSelections: { home: section(as === "home"), away: section(as === "away") },
        operatorSelection: section(as === "operator"),
      } satisfies GetMatchCenterResponse),
    [MANUAL]: (_url, init) => {
      if (init?.method !== "POST")
        return Response.json({
          encounterId: "encounter-1",
          playerStatsEnabled,
          slots: officialMatches,
          home: {
            ...home,
            roster: homeRoster,
          },
          away: { ...away, roster: [{ playerProfileId: "p-luis", displayName: "Luis" }] },
          candidates: state.candidates,
        } satisfies ListManualCandidatesResponse);
      const body = captureManualCandidatesRequestSchema.parse(JSON.parse(String(init.body)));
      sent.push({ path: MANUAL, body });
      const captured = body.slots.map((slot) => {
        // Identical content (score AND players) answers with the existing reference, as the server does.
        const incomingPlayers = slot.players ?? [];
        const same = state.candidates.find(
          (entry) =>
            entry.officialSlot === slot.officialSlot &&
            entry.home.goals === slot.homeGoals &&
            entry.away.goals === slot.awayGoals &&
            JSON.stringify(entry.players) === JSON.stringify(incomingPlayers),
        );
        return (
          same ??
          typed(
            `new-${slot.officialSlot}`,
            slot.officialSlot,
            slot.homeGoals,
            slot.awayGoals,
            body.actingTeamId,
            incomingPlayers,
          )
        );
      });
      state.candidates = [...new Set([...captured, ...state.candidates])];
      return Response.json({ encounterId: "encounter-1", candidates: captured });
    },
  });
  const on = (path: string, after: () => OfficialSelectionViewDto | Response) => {
    api.routes[path] = command(path, after);
  };
  return { api, state, sent, on };
}

const goals = (slot: number, team: { name: string }) =>
  screen.findByLabelText(`Partido ${slot} · Goles de ${team.name}`);
const manualRef = (officialSlot: number, externalId: string) => ({
  officialSlot,
  providerMatchRef: { providerKey: "manual", externalId },
});

beforeEach(async () => {
  await saveSession({
    token: "session-token",
    user: { id: "actor-1", name: "Capi", email: "capi@example.com" },
  });
});

afterEach(async () => {
  cleanupApp();
  await clearSession();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Match Center of a manual competition", () => {
  it.each(["es", "en"] as const)("never names EA in its %s copy", (language) => {
    // The candidate list and the sync controls are not rendered at all.
    const unused = /^(candidate|sync|notConnected|mismatch|slotsDescription)/;
    const texts = (value: unknown): string[] =>
      typeof value === "string"
        ? [value]
        : typeof value === "function"
          ? [String(value("x", "x", "x", "x", "x"))]
          : value && typeof value === "object"
            ? Object.values(value).flatMap(texts)
            : [];
    const named = Object.entries(matchCenterCopy(language, true))
      .filter(([key]) => !unused.test(key))
      .filter(([, value]) => texts(value).some((text) => /\bEA\b/.test(text)))
      .map(([key]) => key);
    expect(named).toEqual([]);
  });

  it("lets a captain type one score and propose it, without anything from EA", async () => {
    const harness = manualApi({ as: "home" });
    harness.on(`${SELECTION}/proposals`, () => fx.pendingSelection([]));
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.type(await goals(1, home), "3");
    expect(document.body.textContent).not.toMatch(/\bEA\b|[Ss]incroniza/);
    expect(screen.queryByRole("button", { name: /Jugadores de/ })).toBeNull();

    // A missing score is named before anything is sent.
    await user.click(screen.getByRole("button", { name: "Revisar marcador" }));
    expect(
      screen.getByText("Partido 1: Escribe de 0 a 99 goles para cada equipo."),
    ).toBeInTheDocument();
    expect(harness.sent).toEqual([]);

    await user.type(await goals(1, away), "1");
    await user.click(screen.getByRole("button", { name: "Revisar marcador" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Proponer el marcador al rival" }),
    );
    expect(await dialog.findByText("Partido 1: Cuervos FC 3–1 Maderas FC")).toBeInTheDocument();
    expect(dialog.getByText(/Cargado por Cuervos FC/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Enviar propuesta" }));

    expect(await screen.findByText("Propuesta enviada al rival.")).toBeInTheDocument();
    expect(harness.sent).toEqual([
      {
        path: MANUAL,
        body: {
          actingTeamId: "team-home",
          slots: [{ officialSlot: 1, homeGoals: 3, awayGoals: 1 }],
        },
      },
      {
        path: `${SELECTION}/proposals`,
        body: {
          actingTeamId: "team-home",
          expectedVersion: 0,
          commandKey: expect.any(String),
          selections: [manualRef(1, "new-1")],
        },
      },
    ]);
    expect(harness.api.requests.some(({ path }) => path.includes("provider-sync"))).toBe(false);
  });

  it("records two matches with their players and checks them against the score", async () => {
    const harness = manualApi({ as: "home", slots: 2, playerStatsEnabled: true });
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.type(await goals(1, home), "2");
    await user.type(await goals(1, away), "1");
    await user.type(await goals(2, home), "0");
    await user.type(await goals(2, away), "0");
    await user.click(screen.getByRole("button", { name: "Partido 1 · Jugadores de Cuervos FC" }));
    await user.click(screen.getByRole("checkbox", { name: "Partido 1 · Ana jugó" }));
    await user.click(
      screen.getByRole("checkbox", { name: "Partido 1 · Jugador 2 sin cuenta de juego jugó" }),
    );
    await user.type(screen.getByLabelText("Partido 1 · Ana · Goles"), "3");
    await user.click(screen.getByRole("button", { name: "Revisar marcador" }));
    expect(screen.getByText(/no pueden superar los goles de su equipo/)).toBeInTheDocument();
    expect(harness.sent).toEqual([]);

    await user.clear(screen.getByLabelText("Partido 1 · Ana · Goles"));
    await user.type(screen.getByLabelText("Partido 1 · Ana · Goles"), "2");
    await user.type(screen.getByLabelText("Partido 1 · Ana · Amarillas"), "1");
    await user.click(screen.getByRole("button", { name: "Revisar marcador" }));

    const dialog = within(await screen.findByRole("dialog"));
    expect(
      await dialog.findByText(
        "Cuervos FC: Ana (2 goles, 1 amarilla); Jugador 2 sin cuenta de juego (jugó)",
      ),
    ).toBeInTheDocument();
    expect(dialog.getByText(/Global: Cuervos FC 2–1 Maderas FC/)).toBeInTheDocument();
    const line = { teamId: "team-home", goals: 0, assists: 0, yellowCards: 0, redCards: 0 };
    expect(harness.sent).toEqual([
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
                { ...line, playerProfileId: "p-ana", goals: 2, yellowCards: 1 },
                { ...line, playerProfileId: "p-none" },
              ],
            },
            { officialSlot: 2, homeGoals: 0, awayGoals: 0, players: [] },
          ],
        },
      },
    ]);
  });

  it("lets the rival confirm the typed scores, scorers included", async () => {
    const scorer = {
      playerProfileId: "p-ana",
      teamId: "team-home",
      goals: 2,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
    };
    const harness = manualApi({
      as: "away",
      slots: 2,
      playerStatsEnabled: true,
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
      candidates: [typed("m-2", 2, 1, 1), typed("m-1", 1, 2, 1, "team-home", [scorer])],
    });
    harness.on(`${SELECTION}/proposals/proposal-1/confirm`, () => fx.approvedSelection());
    const user = userEvent.setup();
    renderApp(ROUTE);

    expect(await screen.findByText("Cuervos FC: Ana (2 goles)")).toBeInTheDocument();
    // Answering is the main task: the form waits behind its own button.
    expect(screen.queryByLabelText("Partido 1 · Goles de Cuervos FC")).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Confirmar propuesta" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Partido 2: Cuervos FC 1–1 Maderas FC")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(harness.sent).toHaveLength(1));
    expect(harness.sent[0]).toMatchObject({
      path: `${SELECTION}/proposals/proposal-1/confirm`,
      body: { actingTeamId: "team-away", expectedVersion: 1 },
    });
  });

  it("lets the rival answer with another score, and says when it is the same one", async () => {
    const harness = manualApi({
      as: "away",
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
      candidates: [typed("m-1", 1, 2, 1)],
    });
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.click(await screen.findByRole("button", { name: "Cargar otro marcador" }));
    await user.click(screen.getByRole("button", { name: "Partir del último marcador cargado" }));
    expect(await goals(1, home)).toHaveValue("2");
    await user.click(screen.getByRole("button", { name: "Revisar marcador" }));
    let dialog = within(await screen.findByRole("dialog", { name: "Proponer otro marcador" }));
    expect(
      dialog.getByText(
        "Es la misma captura (marcador y estadísticas). Enviarla confirma la propuesta del rival.",
      ),
    ).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Cancelar" }));

    await user.clear(await goals(1, home));
    await user.type(await goals(1, home), "0");
    await user.click(screen.getByRole("button", { name: "Revisar marcador" }));
    dialog = within(await screen.findByRole("dialog", { name: "Proponer otro marcador" }));
    expect(
      dialog.getByText(
        "La captura cambia (marcador o estadísticas). La organización resolverá la disputa.",
      ),
    ).toBeInTheDocument();
    expect(await dialog.findByText("Partido 1: Cuervos FC 0–1 Maderas FC")).toBeInTheDocument();
  });

  it("treats an identical 2-1 score with a different assist as a different capture", async () => {
    const initialPlayers = [
      {
        playerProfileId: "p-ana",
        teamId: "team-home",
        goals: 1,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
      },
    ];
    manualApi({
      as: "away",
      playerStatsEnabled: true,
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
      candidates: [typed("m-1", 1, 2, 1, "team-home", initialPlayers)],
    });
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.click(await screen.findByRole("button", { name: "Cargar otro marcador" }));
    await user.click(screen.getByRole("button", { name: "Partir del último marcador cargado" }));
    await user.click(screen.getByRole("button", { name: "Partido 1 · Jugadores de Cuervos FC" }));
    await user.clear(screen.getByLabelText("Partido 1 · Ana · Asistencias"));
    await user.type(screen.getByLabelText("Partido 1 · Ana · Asistencias"), "1");
    await user.click(screen.getByRole("button", { name: "Revisar marcador" }));

    const dialog = within(await screen.findByRole("dialog", { name: "Proponer otro marcador" }));
    expect(
      dialog.getByText(
        "La captura cambia (marcador o estadísticas). La organización resolverá la disputa.",
      ),
    ).toBeInTheDocument();
  });

  it("identifies two roster players without EA accounts by their Futrob names on capture and confirmation", async () => {
    const rosterWithoutEa = [
      { playerProfileId: "p-ana", displayName: "Ana" },
      { playerProfileId: "p-lucia", displayName: "Lucía" },
    ];
    const harness = manualApi({
      as: "home",
      playerStatsEnabled: true,
      homeRoster: rosterWithoutEa,
    });
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.type(await goals(1, home), "1");
    await user.type(await goals(1, away), "0");
    await user.click(screen.getByRole("button", { name: "Partido 1 · Jugadores de Cuervos FC" }));
    await user.click(screen.getByRole("checkbox", { name: "Partido 1 · Lucía jugó" }));
    await user.type(screen.getByLabelText("Partido 1 · Lucía · Goles"), "1");
    await user.click(screen.getByRole("button", { name: "Revisar marcador" }));

    const proposeDialog = within(await screen.findByRole("dialog"));
    expect(await proposeDialog.findByText("Cuervos FC: Lucía (1 gol)")).toBeInTheDocument();
    expect(harness.sent[0]).toMatchObject({
      path: MANUAL,
      body: {
        actingTeamId: "team-home",
        slots: [
          {
            officialSlot: 1,
            homeGoals: 1,
            awayGoals: 0,
            players: [
              {
                playerProfileId: "p-lucia",
                teamId: "team-home",
                goals: 1,
                assists: 0,
                yellowCards: 0,
                redCards: 0,
              },
            ],
          },
        ],
      },
    });
    cleanupApp();

    manualApi({
      as: "away",
      playerStatsEnabled: true,
      homeRoster: rosterWithoutEa,
      selection: fx.pendingSelection(["confirm"]),
      candidates: [
        typed("m-1", 1, 1, 0, "team-home", [
          {
            playerProfileId: "p-lucia",
            teamId: "team-home",
            goals: 1,
            assists: 0,
            yellowCards: 0,
            redCards: 0,
          },
        ]),
      ],
    });
    renderApp(ROUTE);
    expect(await screen.findByText("Cuervos FC: Lucía (1 gol)")).toBeInTheDocument();
  });

  it("lets the rival dispute with a reason", async () => {
    const harness = manualApi({
      as: "away",
      selection: fx.pendingSelection(["confirm", "open_dispute"]),
      candidates: [typed("m-1", 1, 2, 1)],
    });
    harness.on(`${SELECTION}/disputes`, () => fx.disputedSelection());
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.click(await screen.findByRole("button", { name: "Abrir disputa" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.type(dialog.getByLabelText("Motivo"), "Fue 1–1");
    await user.click(dialog.getByRole("button", { name: "Abrir disputa" }));
    expect(await screen.findByText(/^Disputa · Abierta/)).toBeInTheDocument();
    expect(harness.sent).toHaveLength(1);
  });

  it("holds the form until every match has started and explains a refusal for the same reason", async () => {
    const early = manualApi({ as: "home", start: "2999-01-01T00:00:00.000Z" });
    renderApp(ROUTE);
    expect(await screen.findByText("El enfrentamiento aún no se juega")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Comprobar de nuevo" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Partido 1 · Goles de Cuervos FC")).toBeNull();
    expect(early.sent).toEqual([]);
    cleanupApp();

    const { api } = manualApi({ as: "home" });
    const read = api.routes[MANUAL]!;
    api.routes[MANUAL] = (url, init) =>
      init?.method === "POST"
        ? refusal(409, "game_data.manual_capture_slot_not_started")()
        : read(url, init);
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.type(await goals(1, home), "1");
    await user.type(await goals(1, away), "0");
    await user.click(screen.getByRole("button", { name: "Revisar marcador" }));
    expect(await screen.findByText(/Un partido todavía no ha comenzado/)).toBeInTheDocument();
    expect(await goals(1, home)).toHaveValue("1");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    [
      400,
      "results.captured_slot_mismatch",
      "Ese marcador se cargó para otro partido oficial. Elige uno de este partido o cárgalo de nuevo.",
    ],
    [
      409,
      "scheduling.advancement_not_reversible",
      "Este cambio movería a un equipo que ya juega la siguiente fase. No se guardó nada.",
    ],
  ])("explains a %i %s in the dialog that caused it", async (status, code, message) => {
    const harness = manualApi({
      as: "away",
      selection: fx.pendingSelection(["confirm"]),
      candidates: [typed("m-1", 1, 2, 1)],
    });
    harness.on(`${SELECTION}/proposals/proposal-1/confirm`, refusal(status, code));
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(await screen.findByRole("button", { name: "Confirmar propuesta" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Confirmar" }));
    expect(await dialog.findByText(message)).toBeInTheDocument();
  });

  it("lets the organization type a score and make it official", async () => {
    const harness = manualApi({
      as: "operator",
      selection: fx.noSelection(["record_administrative_result"]),
    });
    const record = `${SELECTION}/administrative-result`;
    harness.on(record, () => fx.approvedSelection());
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.click(await screen.findByRole("button", { name: "Cargar marcador" }));
    await user.type(await goals(1, home), "4");
    await user.type(await goals(1, away), "2");
    await user.click(screen.getByRole("button", { name: "Revisar y oficializar" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Revisar resultado" }));
    expect(await dialog.findByText("Partido 1: Cuervos FC 4–2 Maderas FC")).toBeInTheDocument();
    expect(dialog.getByText(/Cargado por la organización/)).toBeInTheDocument();
    await user.type(dialog.getByLabelText("Motivo"), "Acta del árbitro");
    await user.click(dialog.getByRole("checkbox", { name: /Confirmo que se aplica/ }));
    await user.click(dialog.getByRole("button", { name: "Oficializar resultado" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(harness.sent).toEqual([
      {
        path: MANUAL,
        body: { actingTeamId: null, slots: [{ officialSlot: 1, homeGoals: 4, awayGoals: 2 }] },
      },
      {
        path: record,
        body: expect.objectContaining({
          kind: "manual_result",
          reason: "Acta del árbitro",
          slots: [{ ...manualRef(1, "new-1"), source: "provider" }],
        }),
      },
    ]);
  });

  it("retries scores that could not be read and keeps readers out of the form", async () => {
    const harness = manualApi({ as: "home" });
    const read = harness.api.routes[MANUAL]!;
    harness.api.routes[MANUAL] = refusal(503, "results.candidate_data_unavailable");
    const user = userEvent.setup();
    renderApp(ROUTE);
    expect(
      await screen.findByText("No pudimos cargar los marcadores de este enfrentamiento."),
    ).toBeInTheDocument();
    harness.api.routes[MANUAL] = read;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await goals(1, home)).toBeInTheDocument();
    cleanupApp();

    const reader = manualApi({ as: "reader" });
    renderApp(ROUTE);
    expect(
      await screen.findByText(
        "Los capitanes y la organización cargan y confirman el marcador de este partido.",
      ),
    ).toBeInTheDocument();
    expect(reader.api.requests.some(({ path }) => path === MANUAL)).toBe(false);
  });

  it("reads the rival's new proposal and scores on return and keeps what was typed", async () => {
    const appState = mockAppState();
    const harness = manualApi({ as: "away" });
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.type(await goals(1, home), "5");
    await act(async () => appState("background"));
    harness.state.selection = manualSelection(
      fx.pendingSelection(["confirm", "propose_alternative"]),
      1,
    );
    harness.state.candidates = [typed("m-1", 1, 2, 1)];
    await act(async () => appState("active"));

    expect(await screen.findByText("Partido 1: Cuervos FC 2–1 Maderas FC")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cargar otro marcador" }));
    expect(await goals(1, home)).toHaveValue("5");
  });
});
