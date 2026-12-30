import { Linking } from "react-native";
import { mockAppState } from "../../../test/app-state";
import { act, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  CompetitionSanctionDto,
  EncounterCandidateDto,
  EncounterProviderSyncDto,
  EncounterViewDto,
  ListEncounterCandidatesResponse,
  OfficialSelectionViewDto,
  ScheduleChangeRequestDto,
} from "@futrob/api-contracts";
import { matchCenterFixtures as fx } from "@futrob/sdk/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import {
  clearSession,
  getSession,
  getSessionGeneration,
  saveSession,
} from "@/modules/identity/session-store";
import { formatInCompetitionZone } from "./match-center-copy";
import { snapshot } from "@/modules/player-home/player-home.fixtures";
import { apiError, installFakeApi, type FakeRoute } from "../../../test/fake-api";
import { currentLocation, setTestScreenFocused } from "../../../test/expo-router";
import { cleanupApp, renderApp } from "../../../test/render-app";

const ROUTE = "/orgs/org-1/competitions/competition-1/encounters/encounter-1";
const SYNC_PATH = "/encounters/encounter-1/provider-sync";
const runningSync = {
  state: "syncing",
  lastCompletedAt: null,
  nextRetryAt: null,
  lastErrorCode: null,
} satisfies EncounterProviderSyncDto;
const completedSync = {
  state: "succeeded",
  lastCompletedAt: "2026-09-17T01:00:00.000Z",
  cooldownUntil: null,
} satisfies EncounterProviderSyncDto;
const SELECTION = "/organizations/org-1/encounters/encounter-1/official-selection";
const PROPOSE = "encounters.official-selection.propose";
const APPROVE = "encounters.results.approve";

const club = (externalClubId: string, name: string) => ({
  providerKey: "ea-clubs" as const,
  externalClubId,
  name,
  platform: "ps5",
  gameEdition: "fc26",
  imageUrl: null,
});

const view: EncounterViewDto = {
  encounterId: "encounter-1",
  competition: {
    id: "competition-1",
    organizationId: "org-1",
    name: "Liga Futrob",
    timeZone: "America/Lima",
  },
  round: { number: 4, total: 10 },
  scheduledStartAt: "2026-09-17T01:00:00.000Z",
  officialMatchCount: 2,
  home: { teamId: "team-home", name: "Cuervos FC", externalClub: club("club-c", "Cuervos") },
  away: { teamId: "team-away", name: "Maderas FC", externalClub: club("club-m", "Maderas") },
  resolutionMode: "aggregate_score",
  officialMatches: [
    { officialSlot: 1, scheduledStartAt: "2026-09-17T01:00:00.000Z" },
    { officialSlot: 2, scheduledStartAt: "2026-09-17T01:40:00.000Z" },
  ],
  score: null,
  administrativeDecision: null,
  officialSlotSources: [],
};

function candidate(externalId: string, homeGoals: number, awayGoals: number, minute: number) {
  return {
    reference: { providerKey: "ea-clubs", externalId },
    occurredAt: `2026-09-17T01:${String(minute).padStart(2, "0")}:00.000Z`,
    home: { externalClubId: "club-c", name: "Cuervos", goals: homeGoals, imageUrl: null },
    away: { externalClubId: "club-m", name: "Maderas", goals: awayGoals, imageUrl: null },
    game: { edition: "fc26", platform: "ps5", mode: "clubs" },
    metadata: {
      durationSeconds: 1800,
      wasDisconnected: false,
      winnerByForfeit: false,
      completeness: "complete",
    },
    playerObservationCount: 11,
  } satisfies EncounterCandidateDto;
}

const candidates: ListEncounterCandidatesResponse = {
  status: "ready",
  window: { from: "2026-09-16T23:00:00.000Z", to: "2026-09-19T04:00:00.000Z" },
  // Slots on different days: the gap between both windows was never searched (#360).
  windows: [
    { from: "2026-09-16T23:00:00.000Z", to: "2026-09-17T04:00:00.000Z" },
    { from: "2026-09-18T23:00:00.000Z", to: "2026-09-19T04:00:00.000Z" },
  ],
  candidates: [candidate("m-1", 2, 1, 5), candidate("m-2", 1, 1, 45), candidate("m-3", 0, 3, 50)],
};

const json = (data: unknown) => () => Response.json(data);

const SANCTIONS = "/orgs/org-1/competitions/competition-1/sanctions";
const sanctionsPath = "/organizations/org-1/competitions/competition-1/sanctions";
const defeat: CompetitionSanctionDto = {
  id: "sanction-7",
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
  reason: "Alineación indebida",
  imposedByActorId: "actor-1",
  imposedAt: "2026-09-17T02:00:00.000Z",
  requestId: "impose-7",
  revocation: null,
};
const revoked = {
  ...defeat,
  revocation: {
    actorId: "actor-1",
    revokedAt: defeat.imposedAt,
    reason: "Apelación aceptada",
    requestId: "revoke-7",
  },
};

function sanctionsApi(read = true, approve = true) {
  return matchCenterApi({
    access: { approve },
    selection: fx.pendingSelection(["record_administrative_result"]),
    routes: {
      "/authorization/effective-access": json({
        actorId: "actor-1",
        scope: { organizationId: "org-1", competitionId: "competition-1" },
        roles: [],
        permissions: [
          { permission: "competitions.sanctions.read", allowed: read, decidedAt: "competition" },
          { permission: APPROVE, allowed: approve, decidedAt: "competition" },
        ],
      }),
      [sanctionsPath]: json({
        sanctions: [
          defeat,
          { ...revoked, id: "withdrawn" },
          { ...defeat, id: "no-match", encounterId: null },
          { ...defeat, id: "warning", type: "warning" },
        ],
      }),
    },
  });
}

function walkoverHistory(overrides: Partial<ScheduleChangeRequestDto> = {}) {
  const createdAt = "2026-09-12T01:00:00.000Z";
  const responseDeadline = "2026-09-13T01:00:00.000Z";
  const request: ScheduleChangeRequestDto = {
    id: "request-7",
    organizationId: view.competition.organizationId,
    competitionId: view.competition.id,
    encounterId: view.encounterId,
    initiatedByActorId: "captain",
    requestingTeamId: view.home.teamId,
    scope: { type: "entire_encounter" },
    status: "resolved_by_organizer",
    version: 3,
    currentProposalId: "proposal-7",
    proposals: [
      {
        id: "proposal-7",
        proposedStartAt: "2026-09-18T01:00:00.000Z",
        proposedByActorId: "captain",
        proposedByTeamId: view.home.teamId,
        reason: "Viaje",
        createdAt,
        responseDeadline,
      },
    ],
    actions: [
      {
        id: "resolution-7",
        kind: "schedule_change_resolved",
        authority: "organizer",
        actorId: "organizer",
        proposalId: "proposal-7",
        fromVersion: 2,
        toVersion: 3,
        responseDeadline,
        processedAt: responseDeadline,
        resolution: {
          outcome: "walkover_intended",
          winningTeamId: view.away.teamId,
          reason: "Ausencia",
        },
      },
    ],
    decisions: [],
    allowedActions: [],
    blockedActions: [],
    respondAs: null,
    application: null,
    createdAt,
    updatedAt: responseDeadline,
    ...overrides,
  };
  return {
    "/encounters/encounter-1/schedule-change-requests": json({
      requests: [request],
      creation: { blockedReason: null, teams: [], scopes: [] },
    }),
  };
}

type Access = {
  readonly resolve?: boolean;
  readonly home?: boolean;
  readonly away?: boolean;
  readonly approve?: boolean;
};

/**
 * The Match Center API as one actor sees it. `access` decides what `EffectiveAccess` allows per
 * Team and for approval; `selection` is the persisted read, replaced by each command's `after`.
 */
function matchCenterApi({
  access,
  providerSync = null,
  selection = fx.noSelection(),
  routes = {},
}: {
  readonly access: Access;
  readonly providerSync?: EncounterProviderSyncDto | null;
  readonly selection?: OfficialSelectionViewDto;
  readonly routes?: Record<string, FakeRoute>;
}) {
  const state = { selection, providerSync };
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  const command =
    (path: string, after: () => OfficialSelectionViewDto | Response) =>
    (_url: URL, init?: RequestInit) => {
      sent.push({ path, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      const next = after();
      if (next instanceof Response) return next;
      state.selection = next;
      return Response.json(fx.commandResponse(next));
    };
  const viewPath = "/organizations/org-1/encounters/encounter-1";
  const candidatesPath = "/encounters/encounter-1/candidates";
  const scheduleChangesPath = "/encounters/encounter-1/schedule-change-requests";
  const baseRoutes: Record<string, FakeRoute> = {
    "/identity/onboarding": json({
      completed: true,
      completedAt: "2026-09-01T00:00:00.000Z",
      version: 1,
      path: "player",
      currentStep: null,
    }),
    "/identity/account/deletion": json({ deletion: { status: "active" }, blockers: [] }),
    "/organizations/post-auth-destination": json({
      destination: { kind: "personal" },
      memberships: [],
    }),
    [viewPath]: json(view),
    [candidatesPath]: json(candidates),
    // The rescheduling section shares the route; nobody here may request a change.
    [scheduleChangesPath]: json({
      requests: [],
      creation: { blockedReason: null, teams: [], scopes: [] },
    }),
    "/authorization/effective-access": (url) => {
      const permission = url.searchParams.get("permissions") ?? "";
      const teamId = url.searchParams.get("teamId");
      const allowed =
        permission === APPROVE
          ? access.approve === true
          : (permission === PROPOSE ||
              (permission === "encounters.official-selection.resolve" &&
                access.resolve !== false)) &&
            ((teamId === "team-home" && access.home === true) ||
              (teamId === "team-away" && access.away === true));
      return Response.json({
        actorId: "actor-1",
        scope: { organizationId: "org-1" },
        roles: [],
        permissions: [{ permission, allowed, decidedAt: "organization" }],
      });
    },
    [SELECTION]: () => Response.json(state.selection),
    [`${SELECTION}/disputes`]: (url, init) =>
      init?.method === "POST"
        ? routes[`${SELECTION}/disputes`]!(url, init)
        : Response.json(state.selection),
    ...Object.fromEntries(
      Object.entries(routes).filter(([path]) => path !== `${SELECTION}/disputes`),
    ),
  };

  const api = installFakeApi({
    ...baseRoutes,
    "/authorization/effective-access/batch": (_url, init) => fx.accessBatch(init),
    "/organizations/org-1/encounters/encounter-1/match-center": async (url, init) => {
      const encounterRes = await api.routes[viewPath]!(new URL(viewPath, url.origin), init);
      if (!encounterRes.ok) return encounterRes;
      const encounter = (await encounterRes.json()) as EncounterViewDto;
      const candidatesRes = await api.routes[candidatesPath]!(
        new URL(candidatesPath, url.origin),
        init,
      );
      const candidatesSection = candidatesRes.ok
        ? { status: "ready" as const, data: await candidatesRes.json() }
        : { status: "forbidden" as const };
      const scheduleRes = await api.routes[scheduleChangesPath]!(
        new URL(scheduleChangesPath, url.origin),
        init,
      );
      const scheduleChangesSection = scheduleRes.ok
        ? { status: "ready" as const, data: await scheduleRes.json() }
        : { status: "forbidden" as const };
      const homeSelection =
        access.home === true
          ? { status: "ready" as const, data: state.selection }
          : { status: "not_applicable" as const };
      const awaySelection =
        access.away === true
          ? { status: "ready" as const, data: state.selection }
          : { status: "not_applicable" as const };
      const operatorSelection =
        access.approve === true
          ? { status: "ready" as const, data: state.selection }
          : { status: "not_applicable" as const };
      return Response.json({
        encounter,
        candidates: candidatesSection,
        scheduleChanges: scheduleChangesSection,
        providerSync: state.providerSync,
        access: {
          homeCanPropose: access.home === true,
          awayCanPropose: access.away === true,
          canApproveResults: access.approve === true,
        },
        teamSelections: { home: homeSelection, away: awaySelection },
        operatorSelection,
      });
    },
  });
  return { api, state, sent, command };
}

beforeEach(async () => {
  await saveSession({
    token: "session-token",
    user: { id: "actor-1", name: "Capi", email: "capi@example.com" },
  });
});

afterEach(async () => {
  cleanupApp();
  await clearSession();
  setTestScreenFocused(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Match Center on the Encounter route", () => {
  it("lets the home captain assign EA candidates, preview the series and propose it", async () => {
    const harness = matchCenterApi({ access: { home: true } });
    harness.api.routes[`${SELECTION}/proposals`] = harness.command(`${SELECTION}/proposals`, () =>
      fx.pendingSelection([]),
    );
    const user = userEvent.setup();
    renderApp(ROUTE);

    expect(await screen.findByRole("heading", { name: "Cuervos FC VS Maderas FC" })).toBeTruthy();
    expect(await screen.findByText("Actúas por: Cuervos FC")).toBeTruthy();
    expect(await screen.findByText("Aún no hay propuesta")).toBeTruthy();
    const lima = (iso: string) => formatInCompetitionZone(iso, "America/Lima", "es");
    expect(
      await screen.findByText(
        `Buscados entre ${lima("2026-09-16T23:00:00.000Z")} y ${lima("2026-09-17T04:00:00.000Z")}` +
          ` y entre ${lima("2026-09-18T23:00:00.000Z")} y ${lima("2026-09-19T04:00:00.000Z")}`,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("Asigna un partido EA a cada partido oficial para ver la serie."),
    ).toBeTruthy();

    expect(
      (await screen.findByRole("button", { name: "Proponer selección" })).getAttribute(
        "aria-disabled",
      ),
    ).toBe("true");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(harness.sent).toEqual([]);
    expect(screen.getByText(/Elige el partido 1 para Cuervos FC/)).toBeTruthy();

    const [first] = await screen.findAllByRole("button", { name: "Usar en partido 1" });
    await user.click(first!);
    const useInTwo = screen.getAllByRole("button", { name: "Usar en partido 2" });
    await user.click(useInTwo[1]!);
    expect(screen.getByText("Global: Cuervos FC 3–2 Maderas FC · Gana Cuervos FC")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Proponer selección" }));
    const dialog = screen.getByRole("dialog", { name: "Proponer la selección al rival" });
    expect(within(dialog).getByText("Partido 1: Cuervos FC 2–1 Maderas FC")).toBeTruthy();
    expect(within(dialog).getByText("Partido 2: Cuervos FC 1–1 Maderas FC")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Enviar propuesta" }));

    expect(await screen.findByText("Propuesta enviada al rival.")).toBeTruthy();
    expect(screen.getByText(/Le toca responder a Maderas FC/)).toBeTruthy();
    expect(screen.getByText(/Solo los resultados aprobados cuentan/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Usar en partido/ })).toBeNull();
    expect(await screen.findByText("Esperando confirmación del rival")).toBeTruthy();
    expect(harness.sent).toEqual([
      {
        path: `${SELECTION}/proposals`,
        body: {
          actingTeamId: "team-home",
          expectedVersion: 0,
          commandKey: expect.any(String),
          selections: [
            { officialSlot: 1, providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" } },
            { officialSlot: 2, providerMatchRef: { providerKey: "ea-clubs", externalId: "m-2" } },
          ],
        },
      },
    ]);

    harness.state.selection = fx.approvedSelection();
    await user.click(screen.getByRole("button", { name: "Actualizar selección" }));
    expect(await screen.findByText("Versión 2")).toBeTruthy();
    expect(screen.queryByText("Propuesta enviada al rival.")).toBeNull();
  });

  it("distinguishes reversed rematches and lets the captain replace the wrong 2–1 before sending", async () => {
    const first = candidate("first", 2, 1, 2);
    const right = candidate("right", 2, 1, 7);
    const harness = matchCenterApi({
      access: { home: true },
      routes: {
        "/encounters/encounter-1/candidates": json({
          ...candidates,
          candidates: [
            first,
            { ...right, home: right.away, away: right.home },
            candidate("second", 0, 0, 42),
          ],
        }),
      },
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    const options = await screen.findAllByRole("button", { name: "Usar en partido 1" });
    expect(screen.getByText("EA · Localía invertida · Maderas 1–2 Cuervos")).toBeTruthy();
    await user.click(options[0]!);
    await user.click(screen.getAllByRole("button", { name: "Usar en partido 2" })[2]!);
    await user.click(screen.getByRole("button", { name: "Proponer selección" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));
    await user.click(options[1]!);
    await user.click(screen.getByRole("button", { name: "Proponer selección" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/right/)).toBeTruthy();
    expect(dialog.queryByText(/first/)).toBeNull();
    expect(dialog.getByText(/Global.*2–1/)).toBeTruthy();
    expect(harness.sent).toEqual([]);
  });

  it("identifies a single league match when the player has that tournament", async () => {
    const { competitions } = snapshot();
    if (competitions.kind !== "ready") throw new Error("Missing league fixture");
    const league = competitions.data.competitions[0]!;
    matchCenterApi({
      access: { home: true },
      routes: {
        "/competitions/mine": json({
          competitions: [
            { ...league, competition: { ...league.competition, id: view.competition.id } },
          ],
        }),
        "/organizations/org-1/encounters/encounter-1": json({
          ...view,
          officialMatchCount: 1,
          officialMatches: view.officialMatches.slice(0, 1),
          resolutionMode: "independent_matches",
        }),
      },
    });
    renderApp(ROUTE + "?view=player");
    await screen.findByRole("button", { name: "Ver mi plantilla" });
    expect(await screen.findByText("Un partido de liga")).toBeInTheDocument();
  });

  it("shows a player the fixture without team or approval tools even with both permissions", async () => {
    matchCenterApi({ access: { home: true, approve: true } });
    renderApp(ROUTE + "?view=player");
    await screen.findByRole("heading", { name: "Cuervos FC VS Maderas FC" });
    expect(screen.getByText("Dos partidos")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver mi plantilla" })).toBeInTheDocument();
    expect(screen.queryByText(/Actúas por/)).toBeNull();
    expect(screen.queryByText("Partidos EA candidatos")).toBeNull();
    expect(screen.queryByRole("button", { name: /Aprobar|Proponer|Anular/ })).toBeNull();
  });

  it("allows inspection without exposing draft actions to a reader", async () => {
    matchCenterApi({ access: {} });
    renderApp(ROUTE);
    expect(await screen.findByText(/EA · m-1/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Usar en partido/ })).toBeNull();
  });

  it("does not offer rival commands without resolve permission", async () => {
    matchCenterApi({
      access: { away: true, resolve: false },
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
    });
    renderApp(ROUTE);
    expect(
      await screen.findByText("No tienes permiso para responder por este equipo."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirmar propuesta" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Usar en partido/ })).toBeNull();
  });

  it("offers one review action and distinguishes an identical answer from a changed alternative", async () => {
    const harness = matchCenterApi({
      access: { away: true },
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    await screen.findByRole("button", { name: "Confirmar propuesta" });
    const assign = async (slot: number, index: number) =>
      user.click(screen.getAllByRole("button", { name: `Usar en partido ${slot}` })[index]!);
    await assign(1, 0);
    expect(screen.queryByRole("button", { name: "Confirmar propuesta" })).toBeNull();
    await assign(2, 1);
    await user.click(screen.getByRole("button", { name: "Proponer alternativa" }));
    expect(within(screen.getByRole("dialog")).getByText(/Son los mismos partidos/)).toBeTruthy();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));
    await assign(2, 2);
    await user.click(screen.getByRole("button", { name: "Proponer alternativa" }));
    expect(within(screen.getByRole("dialog")).getByText(/La selección cambia/)).toBeTruthy();
    expect(harness.sent).toEqual([]);
  });

  it("checks encounter read after a delayed response before revealing the proposal", async () => {
    const harness = matchCenterApi({
      access: { away: true },
      selection: fx.pendingSelection(["confirm", "reject"]),
    });
    const path = "/organizations/org-1/encounters/encounter-1/match-center";
    const read = harness.api.routes[path]!;
    const started = Promise.withResolvers<Response>();
    const delayed = Promise.withResolvers<Response>();
    harness.api.routes[path] = async (url, init) => {
      started.resolve(await read(url, init));
      return delayed.promise;
    };
    renderApp(ROUTE);
    const response = await started.promise;
    const grant = Promise.withResolvers<Response>();
    const check = vi.fn((_url: URL, _init?: RequestInit) => grant.promise);
    harness.api.routes["/authorization/effective-access/batch"] = check;
    delayed.resolve(response);
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/EA · m-1/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirmar propuesta" })).toBeNull();
    grant.resolve(
      fx.accessBatch(check.mock.calls[0]![1], (permission) => permission !== "encounters.read"),
    );
    await screen.findByText("Enfrentamiento no disponible");
    expect(harness.sent).toEqual([]);
  });

  it.each(["direct", "recovery"])(
    "revalidates a delayed %s read after a captain becomes a player",
    async (visit) => {
      const access = { home: true };
      const harness = matchCenterApi({ access, selection: fx.pendingSelection(["open_dispute"]) });
      const queryClient = createMobileQueryClient();
      const path = "/organizations/org-1/encounters/encounter-1/match-center";
      const read = harness.api.routes[path]!;
      const started = Promise.withResolvers<Response>();
      const delayed = Promise.withResolvers<Response>();
      const check = vi.fn((_url: URL, init?: RequestInit) =>
        fx.accessBatch(init, (permission) => permission === "encounters.read" || access.home),
      );
      harness.api.routes["/authorization/effective-access/batch"] = check;
      if (visit === "recovery") {
        const key = mobileQueryKeys.matchCenter(
          getSessionGeneration(),
          "org-1",
          "competition-1",
          "encounter-1",
        );
        const preload = await read(new URL(path, "https://mobile.test"));
        queryClient.setQueryData([...key, "intent"], await preload.json());
        check.mockImplementationOnce((_url, init) =>
          fx.accessBatch(init, (permission) => permission === "encounters.read"),
        );
      }
      harness.api.routes[path] = async (url, init) => {
        started.resolve(await read(url, init));
        return delayed.promise;
      };
      renderApp(ROUTE, { queryClient });
      const response = await started.promise;
      access.home = false;
      harness.api.routes[path] = read;
      harness.api.routes["/encounters/encounter-1/candidates"] = () => apiError(403);
      delayed.resolve(response);
      await screen.findByText(
        visit === "direct" ? "Candidatos restringidos" : "Enfrentamiento no disponible",
      );
      expect(check).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(/EA · m-1/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Abrir disputa" })).toBeNull();
      expect(harness.sent).toEqual([]);
    },
  );

  it("drops preloaded evidence after losing team permission while retaining encounter read", async () => {
    const access = { home: true };
    const harness = matchCenterApi({ access, selection: fx.pendingSelection(["open_dispute"]) });
    const client = createMobileQueryClient();
    const path = "/organizations/org-1/encounters/encounter-1/match-center";
    const key = mobileQueryKeys.matchCenter(
      getSessionGeneration(),
      "org-1",
      "competition-1",
      "encounter-1",
    );
    const preload = await harness.api.routes[path]!(new URL(path, "https://mobile.test"));
    client.setQueryData([...key, "intent"], await preload.json());
    access.home = false;
    harness.api.routes["/authorization/effective-access/batch"] = (_url, init) =>
      fx.accessBatch(init, (permission) => permission === "encounters.read");
    harness.api.routes["/encounters/encounter-1/candidates"] = () => apiError(403);
    renderApp(ROUTE, { queryClient: client });
    await screen.findByText("Candidatos restringidos");
    expect(screen.queryByText(/EA · m-1/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Abrir disputa" })).toBeNull();
    expect(harness.sent).toEqual([]);
  });

  it.each(["foreground", "focus"])(
    "removes protected content on %s after read access is lost",
    async (event) => {
      const appState = mockAppState();
      const harness = matchCenterApi({ access: { home: true } });
      renderApp(ROUTE);
      await screen.findByText(/EA · m-1/);
      const visible = (value: boolean) =>
        event === "focus" ? setTestScreenFocused(value) : appState(value ? "active" : "background");
      await act(async () => visible(false));
      const pending = Promise.withResolvers<Response>();
      harness.api.routes["/organizations/org-1/encounters/encounter-1/match-center"] = () =>
        pending.promise;
      await act(async () => visible(true));
      expect(screen.queryByText(/EA · m-1/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Proponer selección" })).toBeNull();
      expect(screen.getByRole("button", { name: "Volver" })).toBeTruthy();
      pending.resolve(apiError(404));
      await screen.findByText("Enfrentamiento no disponible");
      expect(screen.queryByText(/EA · m-1/)).toBeNull();
      expect(harness.sent).toEqual([]);
    },
  );

  it("keeps an authorized captain's draft private until the foreground read succeeds", async () => {
    const appState = mockAppState();
    const harness = matchCenterApi({
      access: { away: true },
      selection: fx.pendingSelection(["confirm", "reject"]),
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    await user.type(within(screen.getByRole("dialog")).getByLabelText("Motivo"), "Still private");
    await act(async () => appState("background"));
    const path = "/organizations/org-1/encounters/encounter-1/match-center";
    const read = harness.api.routes[path]!;
    const pending = Promise.withResolvers<void>();
    harness.api.routes[path] = async (url, init) => {
      await pending.promise;
      return read(url, init);
    };
    await act(async () => appState("active"));
    expect(screen.queryByRole("dialog")).toBeNull();
    pending.resolve();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Motivo")).toHaveProperty("value", "Still private");
    expect(harness.sent).toEqual([]);
  });

  it("drops an open reply and its draft after the team loses permission", async () => {
    const appState = mockAppState();
    const access = { away: true, resolve: true };
    const harness = matchCenterApi({
      access,
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
    });
    const user = userEvent.setup();
    const queryClient = createMobileQueryClient();
    renderApp(ROUTE, { queryClient });
    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    await user.type(within(screen.getByRole("dialog")).getByLabelText("Motivo"), "Private draft");
    await act(async () => appState("background"));
    access.resolve = false;
    const grant = Promise.withResolvers<void>();
    const accessPath = "/authorization/effective-access";
    const read = harness.api.routes[accessPath]!;
    const resolve = vi.fn(async (url: URL, init?: RequestInit) => {
      await grant.promise;
      return read(url, init);
    });
    harness.api.routes[accessPath] = (url, init) =>
      url.searchParams.get("permissions") === "encounters.official-selection.resolve"
        ? resolve(url, init)
        : read(url, init);
    await act(async () => appState("active"));
    await waitFor(() => expect(resolve).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
    grant.resolve();
    await screen.findByText("No tienes permiso para responder por este equipo.");
    expect(screen.queryByRole("dialog")).toBeNull();
    access.resolve = true;
    await user.click(screen.getByRole("button", { name: "Actualizar selección" }));
    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    expect(within(screen.getByRole("dialog")).getByLabelText("Motivo")).toHaveProperty("value", "");
    expect(harness.sent).toEqual([]);
  });

  it.each(["denied", "failed", "pending"] as const)(
    "returns a deep-linked captain to My Competitions when fixture access is %s",
    async (status) => {
      const pending = Promise.withResolvers<Response>();
      const access = vi.fn(() => {
        if (status === "pending") return pending.promise;
        if (status === "failed") return apiError(503);
        return Response.json({
          actorId: "actor-1",
          scope: { organizationId: "org-1", competitionId: "competition-1" },
          roles: [],
          permissions: [
            { permission: "competitions.read", allowed: true, decidedAt: "competition" },
            { permission: "encounters.read", allowed: false, decidedAt: "competition" },
          ],
        });
      });
      const { api } = matchCenterApi({
        access: { home: true },
        routes: {
          "/authorization/effective-access": access,
          "/competitions/mine": json({ competitions: [] }),
        },
      });
      renderApp(ROUTE);
      await screen.findByRole("button", { name: "Proponer selección" });
      await waitFor(() => expect(access).toHaveBeenCalledTimes(1));
      await userEvent.setup().click(screen.getByRole("button", { name: "Volver" }));
      expect(currentLocation()?.pathname).toBe("/player/competitions");
      expect(await screen.findByText("Tu club aún no participa en competiciones")).toBeTruthy();
      expect(api.requests.some(({ path }) => path.endsWith("/fixture"))).toBe(false);
    },
  );

  it("returns to the calendar with competition-wide encounter access, even for a captain", async () => {
    const access = vi.fn<FakeRoute>(
      json({
        actorId: "actor-1",
        scope: { organizationId: "org-1", competitionId: "competition-1" },
        roles: [],
        permissions: [{ permission: "encounters.read", allowed: true, decidedAt: "competition" }],
      }),
    );
    matchCenterApi({
      access: { home: true },
      routes: {
        "/authorization/effective-access": access,
        "/organizations/org-1/competitions/competition-1/fixture": json({
          fixture: null,
          teams: [],
        }),
      },
    });
    renderApp(ROUTE);
    await screen.findByRole("button", { name: "Proponer selección" });
    await waitFor(() => expect(access).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(access.mock.calls[0]![0].searchParams)).toEqual({
      organizationId: "org-1",
      competitionId: "competition-1",
      permissions: "encounters.read",
    });
    await userEvent.setup().click(screen.getByRole("button", { name: "Volver" }));
    expect(currentLocation()?.pathname).toBe("/orgs/org-1/competitions/competition-1/fixture");
    expect(await screen.findByText("Aún no hay calendario")).toBeTruthy();
  });

  it("requires fresh detail on a second visit and leaves a denied link via My Competitions", async () => {
    const harness = matchCenterApi({ access: { home: true } });
    const queryClient = createMobileQueryClient();
    renderApp(ROUTE, { queryClient });
    await screen.findByText(/EA · m-1/);
    cleanupApp();
    const pending = Promise.withResolvers<Response>();
    harness.api.routes["/organizations/org-1/encounters/encounter-1/match-center"] = () =>
      pending.promise;
    renderApp(ROUTE, { queryClient });
    await waitFor(() =>
      expect(
        harness.api.requests.filter(({ path }) => path.endsWith("/match-center")),
      ).toHaveLength(2),
    );
    expect(screen.queryByText(/EA · m-1/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Proponer selección" })).toBeNull();
    pending.resolve(apiError(403));
    await screen.findByText("Enfrentamiento no disponible");
    await userEvent.setup().click(screen.getByRole("button", { name: "Volver" }));
    expect(currentLocation()?.pathname).toBe("/player/competitions");
  });

  it("uses the latest approved leg scores and does not label older EA references as official", async () => {
    matchCenterApi({
      access: { home: true },
      selection: fx.approvedSelection(),
      routes: {
        "/organizations/org-1/encounters/encounter-1": json({
          ...view,
          approvedResultId: "result-2",
          officialStateAt: "2026-09-19T01:00:00.000Z",
          score: [
            { homeGoals: 0, awayGoals: 3 },
            { homeGoals: 0, awayGoals: 3 },
          ],
          administrativeDecision: { kind: "walkover", winningTeamId: "team-away" },
          officialSlotSources: ["administrative", "administrative"],
        }),
      },
    });
    renderApp(ROUTE);
    expect(await screen.findByText(/Global: Cuervos FC 0–6/)).toBeTruthy();
    expect(screen.getByText("Victoria por incomparecencia")).toBeTruthy();
    expect(screen.queryByText(/Oficial · Partido/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Usar en partido/ })).toBeNull();
  });

  it("starts EA sync only on request, tracks partial quota and refreshes the candidates once", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const request = Promise.withResolvers<Response>();
    const sync = vi.fn<FakeRoute>((_url, init) =>
      init?.method === "POST" ? request.promise : Response.json(completedSync),
    );
    const harness = matchCenterApi({
      access: { home: true },
      providerSync: { state: "idle" },
      routes: { [SYNC_PATH]: sync },
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    const action = await screen.findByRole("button", { name: "Sincronizar con EA" });
    expect(sync).not.toHaveBeenCalled();
    await user.click(action);
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
    expect(sync.mock.calls[0]![1]?.method).toBe("POST");
    const busy = await screen.findByRole("button", { name: "Sincronizando con EA" });
    expect(busy).toBeDisabled();
    request.resolve(
      Response.json(
        {
          sync: runningSync,
          jobs: [{ id: "job-1", requestId: "request-1" }],
          quotaExhausted: {
            code: "game_data.sync_quota_exhausted",
            planLimit: "provider_sync_jobs",
            max: 60,
            used: 60,
            resetsAt: "2026-10-01T00:00:00.000Z",
          },
        },
        { status: 202 },
      ),
    );
    await screen.findByRole("button", { name: "Ver plan y uso" });
    expect(screen.getByText(/Solo se inició parte/)).toBeTruthy();
    expect(sync).toHaveBeenCalledTimes(1);
    harness.state.providerSync = completedSync;
    harness.api.routes["/encounters/encounter-1/candidates"] = json({
      ...candidates,
      candidates: [candidate("m-new", 2, 1, 6)],
    });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    await screen.findByText(/EA · m-new/);
    expect(screen.queryByText(/EA · m-1/)).toBeNull();
    expect(await screen.findByRole("button", { name: "Sincronizar con EA" })).toBeEnabled();
    await act(() => vi.advanceTimersByTimeAsync(9000));
    expect(sync.mock.calls.map(([, init]) => init?.method)).toEqual(["POST", "GET"]);
    expect(harness.api.requests.filter(({ path }) => path.endsWith("/match-center"))).toHaveLength(
      2,
    );
    expect(harness.sent).toEqual([]);
  });

  it("waits for the server to clear the EA cooldown and leaves stored matches visible", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-09-17T01:00:00Z"));
    const sync = vi.fn<FakeRoute>(json(completedSync));
    matchCenterApi({
      access: { approve: true },
      providerSync: {
        state: "failed",
        lastCompletedAt: view.scheduledStartAt,
        lastErrorCode: "provider.error",
        cooldownUntil: "2026-09-17T01:05:00Z",
      },
      routes: { [SYNC_PATH]: sync },
    });
    renderApp(ROUTE);
    await screen.findByText(/Podrás volver a sincronizar/);
    expect(screen.getByRole("button", { name: "Sincronizar con EA" })).toBeDisabled();
    expect(screen.getByText(/EA · m-1/)).toBeTruthy();
    expect(sync).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Sincronizar con EA" })).toBeEnabled(),
    );
    expect(sync.mock.calls.map(([, init]) => init?.method)).toEqual(["GET"]);
  });

  it("follows an existing sync only while visible and drops the action on refusal", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const appState = mockAppState();
    const sync = vi.fn<FakeRoute>(() => apiError(403));
    const harness = matchCenterApi({
      access: { away: true },
      providerSync: { ...runningSync, nextRetryAt: view.scheduledStartAt },
      routes: { [SYNC_PATH]: sync },
    });
    renderApp(ROUTE);
    expect(await screen.findByRole("button", { name: "Sincronizando con EA" })).toBeDisabled();
    expect(screen.getByText(/Próximo intento/)).toBeTruthy();
    await act(async () => appState("background"));
    await act(() => vi.advanceTimersByTimeAsync(9000));
    expect(sync).not.toHaveBeenCalled();
    await act(async () => appState("active"));
    await screen.findByRole("button", { name: "Sincronizando con EA" });
    harness.state.providerSync = null;
    await act(() => vi.advanceTimersByTimeAsync(3000));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Sincroniza/ })).toBeNull());
    await act(() => vi.advanceTimersByTimeAsync(9000));
    expect(sync.mock.calls.map(([, init]) => init?.method)).toEqual(["GET"]);
    expect(harness.sent).toEqual([]);
  });

  it.each([402, 503])(
    "keeps local refresh separate from an EA request that failed with %s",
    async (status) => {
      const sync = vi.fn<FakeRoute>(() => apiError(status));
      const harness = matchCenterApi({
        access: { home: true },
        providerSync: { state: "idle" },
        routes: { [SYNC_PATH]: sync },
      });
      const user = userEvent.setup();
      renderApp(ROUTE);
      await user.click(await screen.findByRole("button", { name: "Sincronizar con EA" }));
      if (status === 402) {
        const open = vi
          .spyOn(Linking, "openURL")
          .mockRejectedValueOnce(new Error("browser unavailable"))
          .mockResolvedValueOnce(true);
        const plan = await screen.findByRole("button", { name: "Ver plan y uso" });
        await user.click(plan);
        expect(open).toHaveBeenCalledWith(expect.stringMatching(/\/orgs\/org-1\/settings\/plan$/));
        await screen.findByText(/No pudimos abrir el plan/);
        await user.click(plan);
        await waitFor(() => expect(screen.queryByText(/No pudimos abrir el plan/)).toBeNull());
      } else {
        await screen.findByText(/No pudimos comprobar el estado de EA/);
        expect(screen.getByRole("button", { name: "Sincronizar con EA" })).toBeDisabled();
      }
      expect(screen.getByText(/EA · m-1/)).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "Actualizar candidatos" }));
      await waitFor(() =>
        expect(
          harness.api.requests.filter(({ path }) => path.endsWith("/match-center")),
        ).toHaveLength(2),
      );
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Sincronizar con EA" })).toBeEnabled(),
      );
      expect(screen.queryByRole("button", { name: "Ver plan y uso" })).toBeNull();
      expect(sync.mock.calls.map(([, init]) => init?.method)).toEqual(["POST"]);
      expect(harness.sent).toEqual([]);
    },
  );

  it("refreshes permissions after a rejected EA request without resubmitting", async () => {
    const sync = vi.fn<FakeRoute>(() => apiError(403));
    const harness = matchCenterApi({
      access: { home: true },
      providerSync: { state: "idle" },
      routes: { [SYNC_PATH]: sync },
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    const button = await screen.findByRole("button", { name: "Sincronizar con EA" });
    harness.state.providerSync = null;
    await user.click(button);
    await waitFor(() =>
      expect(
        harness.api.requests.filter(({ path }) => path.endsWith("/match-center")),
      ).toHaveLength(2),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: /Sincroniza/ })).toBeNull());
    expect(sync).toHaveBeenCalledTimes(1);
    expect(harness.sent).toEqual([]);
  });

  it("recovers from an unknown EA sync status by refreshing without reposting", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const sync = vi.fn<FakeRoute>(() => apiError(503));
    const harness = matchCenterApi({
      access: { home: true },
      providerSync: runningSync,
      routes: { [SYNC_PATH]: sync },
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    await screen.findByRole("button", { name: "Sincronizando con EA" });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    await screen.findByText(/No pudimos comprobar el estado de EA/);
    expect(screen.getByRole("button", { name: "Sincronizar con EA" })).toBeDisabled();
    harness.state.providerSync = completedSync;
    await user.click(screen.getByRole("button", { name: "Actualizar candidatos" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Sincronizar con EA" })).toBeEnabled(),
    );
    expect(screen.queryByText(/No pudimos comprobar el estado de EA/)).toBeNull();
    expect(sync.mock.calls.map(([, init]) => init?.method)).toEqual(["GET"]);
  });

  it("does not spend EA quota for an approved result or a reader without a sync capability", async () => {
    const sync = vi.fn<FakeRoute>(() => apiError(403));
    matchCenterApi({
      access: { home: true },
      providerSync: { state: "idle" },
      selection: fx.approvedSelection(),
      routes: { [SYNC_PATH]: sync },
    });
    renderApp(ROUTE);
    await screen.findByText(/EA · m-1/);
    expect(screen.queryByRole("button", { name: /Sincroniza/ })).toBeNull();
    cleanupApp();
    matchCenterApi({ access: {}, providerSync: null, routes: { [SYNC_PATH]: sync } });
    renderApp(ROUTE);
    await screen.findByText(/EA · m-1/);
    expect(screen.queryByRole("button", { name: /Sincroniza/ })).toBeNull();
    expect(sync).not.toHaveBeenCalled();
  });

  it("shows a failed EA sync and empty search windows without starting jobs or offering a proposal", async () => {
    const harness = matchCenterApi({
      access: { home: true },
      providerSync: {
        state: "failed",
        lastCompletedAt: view.scheduledStartAt,
        lastErrorCode: "provider.error",
        cooldownUntil: null,
      },
      routes: {
        "/encounters/encounter-1/candidates": json({ ...candidates, candidates: [] }),
      },
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    await screen.findByText("Sin partidos EA todavía");
    expect(screen.getByText(/Falló la sincronización con EA/)).toBeTruthy();
    expect(screen.getByText(/Buscados entre/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Proponer selección" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Actualizar candidatos" }));
    await waitFor(() =>
      expect(
        harness.api.requests.filter(({ path }) => path.endsWith("/match-center")),
      ).toHaveLength(2),
    );
    expect(harness.api.requests.some(({ path }) => path.includes("provider-sync"))).toBe(false);
    expect(harness.sent).toEqual([]);
  });

  it("lets the rival confirm the current proposal at the version it read", async () => {
    const harness = matchCenterApi({
      access: { away: true },
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
    });
    const confirm = `${SELECTION}/proposals/proposal-1/confirm`;
    harness.api.routes[confirm] = harness.command(confirm, () => fx.approvedSelection());
    const user = userEvent.setup();
    renderApp(ROUTE);

    expect(await screen.findByText("Actúas por: Maderas FC")).toBeTruthy();
    expect(await screen.findByText("Esperando confirmación del rival")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Confirmar propuesta" }));
    const dialog = screen.getByRole("dialog", { name: "Confirmar la propuesta del rival" });
    expect(within(dialog).getByText("Partido 1: Cuervos FC 2–1 Maderas FC")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Confirmar" }));

    expect(await screen.findByText("Propuesta confirmada.")).toBeTruthy();
    expect(await screen.findByText("Resultado oficial aprobado")).toBeTruthy();
    expect(screen.getByText(/El resultado aprobado cuenta en la tabla/)).toBeTruthy();
    expect(harness.sent).toEqual([
      {
        path: confirm,
        body: { actingTeamId: "team-away", expectedVersion: 1, commandKey: expect.any(String) },
      },
    ]);
  });

  it("requires a reason to reject, keeps the draft on a conflict and resends nothing", async () => {
    const harness = matchCenterApi({
      access: { away: true },
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
    });
    const reject = `${SELECTION}/proposals/proposal-1/reject`;
    harness.api.routes[reject] = harness.command(reject, () => {
      harness.state.selection = fx.pendingSelection(["confirm", "reject"], 2);
      return Response.json(
        { code: "results.version_conflict", messageKey: "errors.results.version_conflict" },
        { status: 409 },
      );
    });
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    const dialog = screen.getByRole("dialog", { name: "Rechazar la propuesta" });
    await user.click(within(dialog).getByRole("button", { name: "Rechazar propuesta" }));
    expect(within(dialog).getByText("Escribe un motivo para continuar.")).toBeTruthy();
    expect(harness.sent).toEqual([]);

    await user.click(within(dialog).getByLabelText("Motivo"));
    await user.paste(fx.rejectionReason);
    expect(within(dialog).queryByText("Escribe un motivo para continuar.")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Rechazar propuesta" }));

    expect(
      await within(dialog).findByText(
        "La selección cambió: leíste la versión 1 y ahora está en la 2. Revisa el estado actual; tu borrador se conserva y no se reenvió nada.",
      ),
    ).toBeTruthy();
    expect(within(dialog).getByLabelText("Motivo")).toHaveProperty("value", fx.rejectionReason);
    expect(harness.sent).toEqual([
      {
        path: reject,
        body: {
          actingTeamId: "team-away",
          expectedVersion: 1,
          commandKey: expect.any(String),
          reason: fx.rejectionReason,
        },
      },
    ]);
  });

  it.each([false, true])(
    "reports whether the dispute was already open (existing %s)",
    async (existing) => {
      const harness = matchCenterApi({
        access: { home: true },
        selection: fx.pendingSelection(["open_dispute"]),
        routes: {},
      });
      harness.api.routes[`${SELECTION}/disputes`] = (url, init) =>
        init?.method === "POST"
          ? harness.command(`${SELECTION}/disputes`, () => {
              if (!existing) return fx.disputedSelection();
              harness.state.selection = fx.disputedSelection();
              return Response.json({
                ...fx.commandResponse(harness.state.selection),
                actions: [],
                replayed: true,
              });
            })(url, init)
          : Response.json(harness.state.selection);
      const user = userEvent.setup();
      renderApp(ROUTE);

      await user.click(await screen.findByRole("button", { name: "Abrir disputa" }));
      const dialog = screen.getByRole("dialog", { name: "Abrir una disputa" });
      await user.click(within(dialog).getByLabelText("Motivo"));
      await user.paste("Jugamos otro partido.");
      await user.click(within(dialog).getByRole("button", { name: "Abrir disputa" }));

      expect(
        await screen.findByText(
          existing ? "La disputa ya estaba abierta. No se añadió tu motivo." : "Disputa abierta.",
        ),
      ).toBeTruthy();
      if (existing) expect(screen.queryByText("Disputa abierta.")).toBeNull();
      expect(await screen.findByText("Disputa · Abierta")).toBeTruthy();
      expect(harness.sent).toEqual([
        {
          path: `${SELECTION}/disputes`,
          body: {
            actingTeamId: "team-home",
            expectedVersion: 1,
            commandKey: expect.any(String),
            reason: "Jugamos otro partido.",
          },
        },
      ]);
    },
  );

  it("shows no selection or review panel to an actor without those permissions", async () => {
    const harness = matchCenterApi({ access: {} });
    harness.api.routes["/encounters/encounter-1/candidates"] = () => apiError(403);
    renderApp(ROUTE);

    expect(await screen.findByRole("heading", { name: "Cuervos FC VS Maderas FC" })).toBeTruthy();
    expect(await screen.findByText("Candidatos restringidos")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Selección oficial" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Revisión de la organización" })).toBeNull();
    expect(harness.api.requests.some(({ path }) => path.startsWith(SELECTION))).toBe(false);
  });

  it("hides the cached dossier and schedule changes after a 404 revocation and keeps them hidden on a subsequent 503", async () => {
    const harness = matchCenterApi({
      access: { approve: true },
      selection: fx.reviewCase(),
    });
    const queryClient = createMobileQueryClient();
    const user = userEvent.setup();
    renderApp(ROUTE, { queryClient });

    expect(
      await screen.findByRole("heading", { name: "Revisión de la organización" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Actualizar reprogramaciones" })).toBeTruthy();

    // Access revoked mid-session: refetch answers 404 -> cached dossier and schedule changes disappear.
    harness.api.routes["/organizations/org-1/encounters/encounter-1"] = () => apiError(404);
    await user.click(screen.getByRole("button", { name: "Actualizar reprogramaciones" }));

    expect(await screen.findByText("Enfrentamiento no disponible")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Revisión de la organización" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Reprogramaciones" })).toBeNull();

    // A later transient 503 on the same session's QueryClient must NOT resurrect the cached dossier.
    harness.api.routes["/organizations/org-1/encounters/encounter-1"] = () => apiError(503);
    await queryClient.refetchQueries();

    expect(await screen.findByText("Enfrentamiento no disponible")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Revisión de la organización" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Reprogramaciones" })).toBeNull();
  });

  it("shows a recoverable error with retry when candidates are unavailable instead of forbidden", async () => {
    const harness = matchCenterApi({ access: { home: true } });
    harness.api.routes["/organizations/org-1/encounters/encounter-1/match-center"] = () =>
      Response.json({
        encounter: view,
        candidates: { status: "unavailable" },
        scheduleChanges: {
          status: "ready",
          data: { requests: [], creation: { blockedReason: null, teams: [], scopes: [] } },
        },
        providerSync: null,
        access: { homeCanPropose: true, awayCanPropose: false, canApproveResults: false },
        teamSelections: {
          home: { status: "ready", data: fx.noSelection() },
          away: { status: "not_applicable" },
        },
        operatorSelection: { status: "not_applicable" },
      });
    renderApp(ROUTE);

    expect(await screen.findByRole("heading", { name: "Cuervos FC VS Maderas FC" })).toBeTruthy();
    expect(screen.queryByText("Candidatos restringidos")).toBeNull();
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  it("treats an Encounter of another competition as unavailable", async () => {
    matchCenterApi({ access: { home: true } });
    renderApp("/orgs/org-1/competitions/competition-other/encounters/encounter-1");

    expect(await screen.findByText("Enfrentamiento no disponible")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Partidos EA candidatos" })).toBeNull();
  });

  it("explains why there are no candidates when a club is not connected", async () => {
    const harness = matchCenterApi({ access: { home: true } });
    harness.api.routes["/encounters/encounter-1/candidates"] = json({
      status: "clubs_not_connected",
      sides: ["away"],
    });
    renderApp(ROUTE);

    expect(await screen.findByText("Falta conectar un club EA")).toBeTruthy();
    expect(screen.getByText("Maderas FC no tiene un club EA conectado.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Sincroniza/ })).toBeNull();
  });

  it("keeps a session signed in after an earlier session's command is answered with 401", async () => {
    const harness = matchCenterApi({
      access: { away: true },
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
    });
    const confirm = `${SELECTION}/proposals/proposal-1/confirm`;
    let answer: (response: Response) => void = () => undefined;
    harness.api.routes[confirm] = () =>
      new Promise<Response>((resolve) => {
        answer = resolve;
      });
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.click(await screen.findByRole("button", { name: "Confirmar propuesta" }));
    const dialog = screen.getByRole("dialog", { name: "Confirmar la propuesta del rival" });
    await user.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    expect(harness.api.requests.some((request) => request.path === confirm)).toBe(true);

    const next = {
      token: "next-session-token",
      user: { id: "actor-2", name: "B", email: "b@example.com" },
    };
    await saveSession(next);
    const unauthorized = apiError(401);
    answer(unauthorized);

    // Once the stale command has read its 401, B is still signed in and still on the Encounter.
    await vi.waitFor(() => expect(unauthorized.bodyUsed).toBe(true));
    expect(await screen.findByText("Esperando confirmación del rival")).toBeTruthy();
    expect(await getSession()).toEqual(next);
  });

  it("tells apart proposals whose match 2 shares clubs and score by the EA match and its time", async () => {
    const rematch = { ...candidate("m-5", 1, 1, 0), occurredAt: "2026-09-17T02:40:00.000Z" };
    const harness = matchCenterApi({
      access: { approve: true },
      selection: { ...fx.reviewCase(), proposals: [fx.homeProposal, fx.awayRematch] },
    });
    harness.api.routes["/encounters/encounter-1/candidates"] = json({
      ...candidates,
      candidates: [...candidates.candidates, rematch],
    });
    const played = (id: string, iso: string) =>
      `Partido EA ${id} · jugado ${formatInCompetitionZone(iso, "America/Lima", "es")}`;
    const m2 = played("m-2", "2026-09-17T01:45:00.000Z");
    const m5 = played("m-5", rematch.occurredAt);
    const user = userEvent.setup();
    renderApp(ROUTE);

    await user.click(await screen.findByRole("button", { name: "Aprobar una propuesta" }));
    const dialog = screen.getByRole("dialog", { name: "Aprobar una propuesta" });
    const home = within(dialog).getByRole("radio", { name: /Propuesta 1 · ronda 1/ });
    const away = within(dialog).getByRole("radio", { name: /Propuesta 2 · ronda 1/ });
    expect(within(home).getByText(m2)).toBeTruthy();
    expect(within(home).queryByText(m5)).toBeNull();
    expect(within(away).getByText(m5)).toBeTruthy();
    expect(within(away).queryByText(m2)).toBeNull();
  });

  it("still names the EA match of a proposal whose candidates are gone", async () => {
    const harness = matchCenterApi({
      access: { away: true },
      selection: fx.pendingSelection(["confirm", "reject", "propose_alternative"]),
    });
    harness.api.routes["/encounters/encounter-1/candidates"] = json({
      ...candidates,
      candidates: [],
    });
    const user = userEvent.setup();
    renderApp(ROUTE);

    expect(
      (await screen.findByRole("button", { name: "Confirmar propuesta" })).getAttribute(
        "aria-disabled",
      ),
    ).toBe("true");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Partido 1: ya no figura entre los candidatos")).toBeTruthy();
    expect(screen.getByText("Partido EA m-1")).toBeTruthy();
    expect(screen.getByText("Partido EA m-2")).toBeTruthy();
    expect(harness.sent).toEqual([]);
  });

  it("annuls exactly the approved result and records the corrected pair once across reauthorization", async () => {
    const appState = mockAppState();
    const approved: OfficialSelectionViewDto = {
      ...fx.approvedSelection(),
      allowedActions: ["void"],
    };
    const harness = matchCenterApi({ access: { approve: true }, selection: approved });
    const annulling = "/official-results/result-1/void";
    const record = `${SELECTION}/administrative-result`;
    harness.api.routes[annulling] = harness.command(annulling, () => {
      harness.state.selection = {
        ...approved,
        approvedResultId: null,
        allowedActions: ["record_administrative_result"],
        selection: { ...approved.selection!, status: "voided", version: 3 },
      };
      return Response.json({ ...fx.commandResponse(approved).approvedResult, status: "voided" });
    });
    const corrected = {
      ...approved,
      approvedResultId: "result-2",
      selection: { ...approved.selection!, version: 4 },
    };
    harness.api.routes[record] = harness.command(record, () =>
      harness.sent.length === 2 ? apiError(503) : corrected,
    );
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(await screen.findByRole("button", { name: "Anular resultado" }));
    const confirmVoid = within(screen.getByRole("dialog", { name: "Anular el resultado oficial" }));
    await user.click(confirmVoid.getByRole("button", { name: "Confirmar anulación" }));
    expect(confirmVoid.getByText("Escribe un motivo para continuar.")).toBeTruthy();
    expect(harness.sent).toHaveLength(0);
    await user.type(confirmVoid.getByLabelText("Motivo"), "  ");
    expect(confirmVoid.getByText("Escribe un motivo para continuar.")).toBeTruthy();
    await user.type(confirmVoid.getByLabelText("Motivo"), "Partido equivocado  ");
    expect(confirmVoid.queryByText("Escribe un motivo para continuar.")).toBeNull();
    await act(async () => appState("background"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Revisión de la organización")).toBeNull();
    await act(async () => appState("active"));
    await user.click(await screen.findByRole("button", { name: "Confirmar anulación" }));
    expect(
      await screen.findByText("Resultado anulado. Puedes registrar otro resultado."),
    ).toBeTruthy();
    expect(harness.sent).toEqual([{ path: annulling, body: { reason: "Partido equivocado" } }]);

    await user.click(
      await screen.findByRole("button", { name: "Registrar resultado administrativo" }),
    );
    const form = within(screen.getByRole("dialog"));
    await user.click(form.getByRole("radio", { name: "Resultado manual" }));
    await user.type(form.getByLabelText("Partido 1 · Goles de Cuervos FC"), "1");
    await user.type(form.getByLabelText("Partido 1 · Goles de Maderas FC"), "3");
    await user.click(form.getByRole("radio", { name: "Partido 2 · Partido EA" }));
    await user.click(form.getByRole("radio", { name: /EA · m-2/ }));
    await user.click(form.getByRole("button", { name: "Revisar resultado" }));
    const review = within(screen.getByRole("dialog"));
    expect(review.getByText(/Cuervos FC 1–3 Maderas FC/)).toBeTruthy();
    expect(review.getByText(/Partido EA m-2/)).toBeTruthy();
    await user.type(review.getByLabelText("Motivo"), "Marcador corregido");
    await user.click(review.getByRole("button", { name: "Oficializar resultado" }));
    expect(harness.sent).toHaveLength(1);
    await user.click(review.getByRole("checkbox", { name: /Confirmo/ }));
    await user.click(review.getByRole("button", { name: "Oficializar resultado" }));
    await review.findByRole("button", { name: "Reintentar" });
    await act(async () => setTestScreenFocused(false));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/EA · m-2/)).toBeNull();
    await act(async () => setTestScreenFocused(true));
    const resumed = within(await screen.findByRole("dialog"));
    expect(resumed.getByLabelText("Motivo")).toHaveProperty("value", "Marcador corregido");
    expect(harness.sent).toHaveLength(2);
    await user.click(resumed.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Resultado administrativo oficializado.")).toBeTruthy();
    expect(screen.queryByText("Resultado anulado. Puedes registrar otro resultado.")).toBeNull();
    expect(harness.sent[1]).toMatchObject({
      path: record,
      body: {
        expectedVersion: 3,
        kind: "manual_result",
        confirmed: true,
        reason: "Marcador corregido",
        slots: [
          { officialSlot: 1, source: "administrative", homeGoals: 1, awayGoals: 3 },
          {
            officialSlot: 2,
            source: "provider",
            providerMatchRef: { providerKey: "ea-clubs", externalId: "m-2" },
          },
        ],
      },
    });
    expect(harness.sent[2]).toEqual(harness.sent[1]);
    harness.state.selection = {
      ...corrected,
      approvedResultId: "result-3",
      selection: { ...corrected.selection, version: 6 },
    };
    await user.click(screen.getByRole("button", { name: "Actualizar expediente" }));
    await waitFor(() =>
      expect(screen.queryByText("Resultado administrativo oficializado.")).toBeNull(),
    );
  });

  it("reviews the sanctioned team's defeat, returns to sanctions and sends exactly one linked approval", async () => {
    const harness = sanctionsApi();
    const path = `${SELECTION}/administrative-result`;
    harness.api.routes[path] = harness.command(path, () => fx.approvedSelection());
    const user = userEvent.setup();
    renderApp(SANCTIONS);
    const open = async () =>
      user.click(await screen.findByRole("button", { name: "Oficializar derrota" }));
    await open();
    let form = within(await screen.findByRole("dialog"));
    expect(form.getByText(/Equipo sancionado: Cuervos FC/)).toBeTruthy();
    expect(form.getByText("Derrota administrativa · Maderas FC")).toBeTruthy();
    expect(form.queryByRole("radio", { name: "Cuervos FC" })).toBeNull();
    await user.click(form.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(await screen.findByText(/Apelación aceptada/)).toBeTruthy();
    await open();
    form = within(await screen.findByRole("dialog"));
    await user.click(form.getByRole("button", { name: "Revisar resultado" }));
    expect(form.getByText(/Global: Cuervos FC 0–6 Maderas FC/)).toBeTruthy();
    expect(form.getByLabelText<HTMLInputElement>("Motivo").value).toBe("");
    await user.type(form.getByLabelText("Motivo"), "Decisión verificada");
    await act(async () => setTestScreenFocused(false));
    const source = Promise.withResolvers<Response>();
    const previousRead = harness.api.routes[sanctionsPath]!;
    harness.api.routes[sanctionsPath] = () => source.promise;
    await act(async () => setTestScreenFocused(true));
    await screen.findByText("Revisión de la organización");
    expect(screen.queryByRole("dialog")).toBeNull();
    source.resolve(Response.json({ sanctions: [defeat] }));
    harness.api.routes[sanctionsPath] = previousRead;
    form = within(await screen.findByRole("dialog"));
    expect(form.getByLabelText("Motivo")).toHaveProperty("value", "Decisión verificada");
    await user.click(form.getByRole("checkbox", { name: /Confirmo/ }));
    expect(harness.sent).toHaveLength(0);
    // Hold the post-approval refresh so the pending state is observable.
    const refresh = Promise.withResolvers<void>();
    harness.api.routes["/organizations/org-1/encounters/encounter-1"] = () =>
      refresh.promise.then(json(view));
    await user.click(form.getByRole("button", { name: "Oficializar resultado" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Actualizar expediente" })).toHaveAttribute(
        "aria-disabled",
        "true",
      ),
    );
    expect(form.getByRole("button", { name: "Oficializar resultado" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(form.queryByText(/Esta acción ya no está disponible/)).toBeNull();
    expect(screen.queryByText("Resultado administrativo oficializado.")).toBeNull();
    refresh.resolve();
    expect(await screen.findByText("Resultado administrativo oficializado.")).toBeTruthy();
    expect(harness.sent).toHaveLength(1);
    expect(harness.sent[0]).toMatchObject({
      path,
      body: {
        expectedVersion: 1,
        kind: "administrative_defeat",
        winningTeamId: "team-away",
        origin: { type: "sanction", id: defeat.id },
        reason: "Decisión verificada",
        confirmed: true,
      },
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    // Annulment can make the command available again. The original link must not replay.
    const approved = fx.approvedSelection();
    harness.state.selection = {
      ...approved,
      approvedResultId: null,
      allowedActions: ["record_administrative_result"],
      selection: { ...approved.selection!, status: "voided", version: 3 },
    };
    await user.click(screen.getByRole("button", { name: "Actualizar expediente" }));
    expect(await screen.findByRole("button", { name: "Oficializar derrota" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([revoked, { ...defeat, teamId: "team-away" }, { ...defeat, encounterId: "other" }])(
    "rechecks the sanction before opening a linked draft (%#)",
    async (changed) => {
      const harness = sanctionsApi();
      const user = userEvent.setup();
      renderApp(SANCTIONS);
      const open = await screen.findByRole("button", { name: "Oficializar derrota" });
      harness.api.routes[sanctionsPath] = json({ sanctions: [changed] });
      await user.click(open);
      expect(await screen.findByText(/Esta sanción no respalda/)).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(harness.sent).toHaveLength(0);
    },
  );

  it("keeps sanctions read access separate from result approval", async () => {
    sanctionsApi(true, false);
    renderApp(SANCTIONS);
    expect(await screen.findByText(/Apelación aceptada/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Oficializar derrota" })).toBeNull();
  });

  it("does not read sanctions on a denied deep link", async () => {
    const harness = sanctionsApi(false);
    const read = vi.fn(json({ sanctions: [defeat] }));
    harness.api.routes[sanctionsPath] = read;
    renderApp(SANCTIONS);
    expect(await screen.findByText("No tienes acceso")).toBeTruthy();
    expect(read).not.toHaveBeenCalled();
  });

  it("discards cached sanction details if the arrival read is refused", async () => {
    const harness = sanctionsApi();
    const user = userEvent.setup();
    renderApp(SANCTIONS);
    const open = await screen.findByRole("button", { name: "Oficializar derrota" });
    harness.api.routes[sanctionsPath] = () => apiError(403);
    await user.click(open);
    expect(await screen.findByText("No tienes acceso")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Oficializar derrota" })).toBeNull();
    expect(screen.queryByText(defeat.reason)).toBeNull();
    expect(harness.sent).toHaveLength(0);
  });

  it("orients the defeat of the away team and returns a direct link to an empty sanctions list", async () => {
    const harness = sanctionsApi();
    harness.api.routes[sanctionsPath] = json({
      sanctions: [{ ...defeat, teamId: "team-away", teamName: "Maderas FC" }],
    });
    const user = userEvent.setup();
    renderApp(
      `${ROUTE}?administrative=administrative_defeat&loser=team-away&originType=sanction&originId=sanction-7`,
    );
    const form = within(await screen.findByRole("dialog"));
    expect(form.getByText("Derrota administrativa · Cuervos FC")).toBeTruthy();
    await user.click(form.getByRole("button", { name: "Revisar resultado" }));
    expect(form.getByText(/Global: Cuervos FC 6–0 Maderas FC/)).toBeTruthy();
    await user.click(form.getByRole("button", { name: "Cerrar" }));
    harness.api.routes[sanctionsPath] = json({ sanctions: [] });
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(await screen.findByText("Sin sanciones")).toBeTruthy();
    expect(currentLocation()?.pathname).toBe(SANCTIONS);
    expect(harness.sent).toHaveLength(0);
  });

  it("links a resolved walkover to its request only after review and explicit approval", async () => {
    const harness = matchCenterApi({
      access: { approve: true },
      selection: fx.pendingSelection(["record_administrative_result"]),
      routes: walkoverHistory(),
    });
    const path = `${SELECTION}/administrative-result`;
    const approved = fx.approvedSelection();
    harness.api.routes[path] = harness.command(path, () => ({
      ...approved,
      actions: [
        {
          ...approved.actions[1]!,
          type: "administrative_result_approved",
          capacity: "operator",
          officialResultId: approved.approvedResultId,
          details: {
            administrative: {
              kind: "walkover",
              winningTeamId: "team-away",
              round: 1,
              slotSources: ["administrative", "administrative"],
              origin: { type: "schedule_change_request", id: "request-7" },
            },
          },
        },
      ],
    }));
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(await screen.findByRole("button", { name: /Ver historial de propuestas/ }));
    const open = screen.getByRole("button", { name: "Oficializar walkover" });
    await user.click(open);
    let form = within(screen.getByRole("dialog"));
    expect(form.getByText(/La resolución de la reprogramación/)).toBeTruthy();
    expect(form.getByText("Victoria por incomparecencia · Maderas FC")).toBeTruthy();
    expect(form.queryByRole("radio", { name: "Cuervos FC" })).toBeNull();
    await user.click(form.getByRole("button", { name: "Revisar resultado" }));
    expect(form.getByText(/Global: Cuervos FC 0–6 Maderas FC/)).toBeTruthy();
    expect(form.getByLabelText<HTMLInputElement>("Motivo").value).toBe("");
    await user.click(form.getByRole("button", { name: "Oficializar resultado" }));
    expect(form.getByText("Escribe un motivo para continuar.")).toBeTruthy();
    await user.type(form.getByLabelText("Motivo"), "Ausencia verificada");
    await act(async () => setTestScreenFocused(false));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Ausencia")).toBeNull();
    await act(async () => setTestScreenFocused(true));
    form = within(await screen.findByRole("dialog"));
    expect(form.getByLabelText("Motivo")).toHaveProperty("value", "Ausencia verificada");
    await user.click(form.getByRole("button", { name: "Oficializar resultado" }));
    expect(form.getByText("Confirma la decisión para continuar.")).toBeTruthy();
    expect(harness.sent).toHaveLength(0);
    await user.click(form.getByRole("checkbox", { name: /Confirmo/ }));
    await user.click(form.getByRole("button", { name: "Oficializar resultado" }));
    expect(await screen.findByText("Resultado administrativo oficializado.")).toBeTruthy();
    expect(harness.sent).toHaveLength(1);
    expect(harness.sent[0]).toMatchObject({
      path,
      body: {
        expectedVersion: 1,
        kind: "walkover",
        winningTeamId: "team-away",
        origin: { type: "schedule_change_request", id: "request-7" },
        confirmed: true,
        reason: "Ausencia verificada",
        slots: [1, 2].map((officialSlot) => ({
          officialSlot,
          source: "administrative",
          homeGoals: 0,
          awayGoals: 3,
        })),
      },
    });
    expect(screen.queryByRole("button", { name: "Oficializar walkover" })).toBeNull();
    expect(screen.getByText(/Walkover oficializado/)).toBeTruthy();
    harness.state.selection = fx.noSelection(["record_administrative_result"]);
    await user.click(screen.getByRole("button", { name: "Actualizar expediente" }));
    expect(await screen.findByRole("button", { name: "Oficializar walkover" })).toBeTruthy();
    expect(screen.queryByText(/Walkover oficializado/)).toBeNull();
  });

  it("drops the walkover dialog and both result controls after an approval refusal", async () => {
    const harness = matchCenterApi({
      access: { approve: true },
      selection: fx.noSelection(["record_administrative_result"]),
      routes: walkoverHistory(),
    });
    const path = `${SELECTION}/administrative-result`;
    harness.api.routes[path] = harness.command(path, () => apiError(403));
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(await screen.findByRole("button", { name: /Ver historial de propuestas/ }));
    await user.click(screen.getByRole("button", { name: "Oficializar walkover" }));
    const form = within(screen.getByRole("dialog"));
    await user.click(form.getByRole("button", { name: "Revisar resultado" }));
    await user.type(form.getByLabelText("Motivo"), "Verificado");
    await user.click(form.getByRole("checkbox", { name: /Confirmo/ }));
    await user.click(form.getByRole("button", { name: "Oficializar resultado" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("button", { name: "Oficializar walkover" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Registrar resultado administrativo" })).toBeNull();
    expect(screen.queryByText(/Walkover oficializado/)).toBeNull();
    expect(harness.sent).toHaveLength(1);
  });

  it("keeps a cancelled walkover separate from the normal administrative draft", async () => {
    const harness = matchCenterApi({
      access: { approve: true },
      selection: fx.noSelection(["record_administrative_result"]),
      routes: walkoverHistory(),
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(await screen.findByRole("button", { name: /Ver historial de propuestas/ }));
    await user.click(screen.getByRole("button", { name: "Oficializar walkover" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Registrar resultado administrativo" }));
    const form = within(screen.getByRole("dialog"));
    expect(form.queryByText(/La resolución de la reprogramación/)).toBeNull();
    expect(form.getByRole("radio", { name: "Resultado manual" })).toBeTruthy();
    expect(form.queryByLabelText("Partido 1 · Goles de Cuervos FC")).toBeNull();
    expect(harness.sent).toHaveLength(0);
  });

  it.each([
    ["captain", { home: true }, fx.noSelection(["record_administrative_result"]), {}],
    ["no command", { approve: true }, fx.noSelection([]), {}],
    ["already approved", { approve: true }, fx.approvedSelection(), {}],
    [
      "different encounter",
      { approve: true },
      fx.noSelection(["record_administrative_result"]),
      { encounterId: "other" },
    ],
    [
      "unresolved request",
      { approve: true },
      fx.noSelection(["record_administrative_result"]),
      { status: "escalated" },
    ],
  ] as const)(
    "does not offer a walkover shortcut for %s",
    async (_label, access, selection, request) => {
      matchCenterApi({ access, selection, routes: walkoverHistory(request) });
      const user = userEvent.setup();
      renderApp(ROUTE);
      await user.click(await screen.findByRole("button", { name: /Ver historial de propuestas/ }));
      expect(screen.queryByRole("button", { name: "Oficializar walkover" })).toBeNull();
    },
  );

  it("clears only the corrected administrative warning before the next submit", async () => {
    const harness = matchCenterApi({
      access: { approve: true },
      selection: fx.noSelection(["record_administrative_result"]),
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(
      await screen.findByRole("button", { name: "Registrar resultado administrativo" }),
    );
    const form = within(screen.getByRole("dialog"));
    await user.click(form.getByRole("radio", { name: "Derrota administrativa" }));
    const review = form.getByRole("button", { name: "Revisar resultado" });
    await user.click(review);
    expect(form.getByText("Elige el equipo ganador.")).toBeTruthy();
    await user.click(form.getByRole("radio", { name: "Maderas FC" }));
    expect(form.queryByRole("alert")).toBeNull();
    await user.click(review);
    const submit = form.getByRole("button", { name: "Oficializar resultado" });
    await user.click(submit);
    const reason = form.getByLabelText("Motivo");
    await user.type(reason, "  ");
    expect(form.getByText("Escribe un motivo para continuar.")).toBeTruthy();
    await user.type(reason, "Sanción");
    expect(form.queryByRole("alert")).toBeNull();
    await user.click(submit);
    expect(form.getByText("Confirma la decisión para continuar.")).toBeTruthy();
    await user.click(form.getByRole("checkbox", { name: /Confirmo/ }));
    expect(form.queryByRole("alert")).toBeNull();
    expect(harness.sent).toHaveLength(0);
  });

  it("requires another review after an administrative decision conflicts and never resends on cancel", async () => {
    const harness = matchCenterApi({
      access: { approve: true },
      selection: fx.noSelection(["record_administrative_result"]),
    });
    const path = `${SELECTION}/administrative-result`;
    harness.api.routes[path] = harness.command(path, () => {
      harness.state.selection = fx.pendingSelection(["record_administrative_result"]);
      return Response.json(
        { code: "results.version_conflict", messageKey: "errors.results.version_conflict" },
        { status: 409 },
      );
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(
      await screen.findByRole("button", { name: "Registrar resultado administrativo" }),
    );
    const form = within(screen.getByRole("dialog"));
    await user.click(form.getByRole("radio", { name: "Victoria por incomparecencia" }));
    await user.click(form.getByRole("radio", { name: "Maderas FC" }));
    await user.click(form.getByRole("button", { name: "Revisar resultado" }));
    expect(form.getByText(/Global: Cuervos FC 0–6 Maderas FC/)).toBeTruthy();
    await user.type(form.getByLabelText("Motivo"), "Incomparecencia");
    await user.click(form.getByRole("checkbox", { name: /Confirmo/ }));
    await user.click(form.getByRole("button", { name: "Oficializar resultado" }));
    expect(await form.findByText(/tu borrador se conserva/)).toBeTruthy();
    expect(harness.sent[0]?.body).toMatchObject({
      expectedVersion: 0,
      kind: "walkover",
      winningTeamId: "team-away",
    });
    expect(
      form.getByRole("button", { name: "Oficializar resultado" }).getAttribute("aria-disabled"),
    ).toBe("true");
    await user.click(form.getByRole("button", { name: "Editar resultado" }));
    await user.click(form.getByRole("button", { name: "Revisar resultado" }));
    expect(form.getByDisplayValue("Incomparecencia")).toBeTruthy();
    await user.click(form.getByRole("button", { name: "Oficializar resultado" }));
    expect(form.getByText("Confirma la decisión para continuar.")).toBeTruthy();
    await user.click(form.getByRole("button", { name: "Editar resultado" }));
    await user.click(form.getByRole("button", { name: "Cancelar" }));
    expect(harness.sent).toHaveLength(1);
    expect(screen.queryByText("Resultado administrativo oficializado.")).toBeNull();
  });

  it("hides actions for a mismatched approval and when the server grants neither command", async () => {
    const harness = matchCenterApi({
      access: { home: true, approve: true },
      selection: { ...fx.approvedSelection(), allowedActions: ["void"] },
      routes: {
        "/organizations/org-1/encounters/encounter-1": json({
          ...view,
          approvedResultId: "replacement",
        }),
      },
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    expect(await screen.findByRole("button", { name: "Actualizar expediente" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Anular resultado" })).toBeNull();
    harness.state.selection = fx.noSelection([]);
    await user.click(screen.getByRole("button", { name: "Actualizar expediente" }));
    expect(await screen.findAllByText("Aún no hay propuesta")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Registrar resultado administrativo" })).toBeNull();
  });

  it("discards the annulment draft if approval access is lost and later restored", async () => {
    const access = { approve: true };
    const harness = matchCenterApi({
      access,
      selection: { ...fx.resolvedByApproval(), allowedActions: ["void"] },
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    const open = () => screen.findByRole("button", { name: "Anular resultado" });
    await user.click(await open());
    await user.type(screen.getByLabelText("Motivo"), "Private");
    await act(async () => setTestScreenFocused(false));
    access.approve = false;
    await act(async () => setTestScreenFocused(true));
    await screen.findByText(/EA · m-1/);
    expect(screen.queryByText("Revisión de la organización")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => setTestScreenFocused(false));
    access.approve = true;
    await act(async () => setTestScreenFocused(true));
    await user.click(await open());
    expect(screen.getByLabelText("Motivo")).toHaveProperty("value", "");
    expect(harness.sent).toHaveLength(0);
  });

  it("drops the annulment and private history when approval permission is revoked", async () => {
    const access = { approve: true };
    const harness = matchCenterApi({
      access,
      selection: { ...fx.resolvedByApproval(), allowedActions: ["void"] },
    });
    const path = "/official-results/result-1/void";
    harness.api.routes[path] = harness.command(path, () => {
      access.approve = false;
      return apiError(403);
    });
    const user = userEvent.setup();
    renderApp(ROUTE);
    await user.click(await screen.findByRole("button", { name: "Anular resultado" }));
    await user.type(screen.getByLabelText("Motivo"), "Revisar el partido");
    await user.click(screen.getByRole("button", { name: "Confirmar anulación" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText("Revisión de la organización")).toBeNull();
    expect(screen.queryByText("Anular resultado")).toBeNull();
    expect(screen.queryByText("Registrar resultado administrativo")).toBeNull();
    expect(harness.sent).toHaveLength(1);
  });

  it("asks the operator to acknowledge integrity warnings before approving", async () => {
    const harness = matchCenterApi({
      access: { approve: true },
      selection: fx.reviewCase({ integrityFlags: fx.m3Disconnected }),
      routes: {},
    });
    const resolve = `${SELECTION}/disputes/resolve`;
    harness.api.routes[resolve] = harness.command(resolve, () => fx.resolvedByApproval());
    const user = userEvent.setup();
    renderApp(ROUTE);

    expect(
      await screen.findByRole("heading", { name: "Revisión de la organización" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Selección oficial" })).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Aprobar una propuesta" }));
    const dialog = screen.getByRole("dialog", { name: "Aprobar una propuesta" });
    await user.click(within(dialog).getByRole("button", { name: "Aprobar propuesta" }));
    expect(within(dialog).getByText("Elige la propuesta que vas a aprobar.")).toBeTruthy();
    await user.click(within(dialog).getByRole("radio", { name: /Propuesta 2 · ronda 1/ }));
    expect(within(dialog).queryByText("Elige la propuesta que vas a aprobar.")).toBeNull();
    await user.click(within(dialog).getByLabelText("Motivo"));
    await user.paste(fx.approvalReason);
    await user.click(within(dialog).getByRole("button", { name: "Aprobar propuesta" }));
    expect(
      within(dialog).getByText("Confirma que revisaste los avisos de integridad para aprobar."),
    ).toBeTruthy();
    expect(harness.sent).toEqual([]);

    await user.click(
      within(dialog).getByRole("checkbox", {
        name: "Revisé los avisos de integridad y apruebo igualmente",
      }),
    );
    expect(
      within(dialog).queryByText("Confirma que revisaste los avisos de integridad para aprobar."),
    ).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Aprobar propuesta" }));

    expect(await screen.findByText("Propuesta aprobada. El resultado ya es oficial.")).toBeTruthy();
    expect(harness.sent).toEqual([
      {
        path: resolve,
        body: {
          expectedVersion: 4,
          commandKey: expect.any(String),
          reason: fx.approvalReason,
          decision: {
            type: "approve_proposal",
            proposalId: "proposal-2",
            acknowledgeIntegrityFlags: true,
          },
        },
      },
    ]);
  });
});

describe("Match Center entry points", () => {
  const disputes = {
    competition: { id: "competition-1", name: "Liga Futrob", timeZone: "America/Lima" },
    disputes: [
      {
        encounterId: "encounter-1",
        status: "disputed",
        home: { teamId: "team-home", name: "Cuervos FC" },
        away: { teamId: "team-away", name: "Maderas FC" },
        scheduledStartAt: view.scheduledStartAt,
        since: "2026-09-17T04:00:00.000Z",
        dispute: null,
      },
    ],
  };

  it("lists the competition's disputes for an operator and opens the Encounter", async () => {
    const harness = matchCenterApi({ access: { approve: true }, selection: fx.disputeCase() });
    harness.api.routes["/organizations/org-1/competitions/competition-1/disputes"] = json(disputes);
    const user = userEvent.setup();
    renderApp("/orgs/org-1/competitions/competition-1/disputes");

    await user.click(
      await screen.findByRole("button", { name: "Revisar la disputa de Cuervos FC vs Maderas FC" }),
    );
    expect(currentLocation()?.pathname).toBe(ROUTE);
    expect(await screen.findByRole("button", { name: "Tomar el caso" })).toBeTruthy();
    expect(harness.api.requests.filter(({ path }) => path.endsWith("/match-center"))).toHaveLength(
      1,
    );
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(currentLocation()?.pathname).toBe("/orgs/org-1/competitions/competition-1/disputes");
  });

  it("shows the empty state when nothing waits on the organization", async () => {
    const harness = matchCenterApi({ access: { approve: true } });
    harness.api.routes["/organizations/org-1/competitions/competition-1/disputes"] = json({
      ...disputes,
      disputes: [],
    });
    renderApp("/orgs/org-1/competitions/competition-1/disputes");

    expect(await screen.findByText("No hay disputas pendientes")).toBeTruthy();
  });

  it("shows a refused disputes list as unavailable, not as empty", async () => {
    const harness = matchCenterApi({ access: {} });
    harness.api.routes["/organizations/org-1/competitions/competition-1/disputes"] = () =>
      apiError(403);
    renderApp("/orgs/org-1/competitions/competition-1/disputes");

    expect(await screen.findByText("Competición no disponible")).toBeTruthy();
    expect(screen.queryByText("No hay disputas pendientes")).toBeNull();
  });

  it("exposes rival confirmation for a dual-role organizer+away captain and hides forbidden team noise for a pure organizer (#564)", async () => {
    const awayPending = fx.pendingSelection([
      "confirm",
      "reject",
      "propose_alternative",
      "open_dispute",
    ]);
    const operatorDossier = {
      ...fx.disputeCase(),
      selection: awayPending.selection,
      activeDispute: null,
      allowedActions: [] as string[],
    };
    const harness = matchCenterApi({
      access: { home: true, away: true, approve: true },
      selection: awayPending,
    });
    harness.api.routes["/organizations/org-1/encounters/encounter-1/match-center"] = () =>
      Response.json({
        encounter: view,
        candidates: { status: "ready", data: candidates },
        scheduleChanges: {
          status: "ready",
          data: { requests: [], creation: { blockedReason: null, teams: [], scopes: [] } },
        },
        providerSync: null,
        access: { homeCanPropose: true, awayCanPropose: true, canApproveResults: true },
        teamSelections: {
          home: { status: "forbidden" },
          away: { status: "ready", data: awayPending },
        },
        operatorSelection: { status: "ready", data: operatorDossier },
      });
    const dual = renderApp(ROUTE);

    expect(await screen.findByRole("button", { name: "Confirmar propuesta" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Revisión de la organización" })).toBeTruthy();
    dual.unmount();

    // Pure organizer with no Team representation hides the forbidden Team panel alongside review.
    harness.api.routes["/organizations/org-1/encounters/encounter-1/match-center"] = () =>
      Response.json({
        encounter: view,
        candidates: { status: "ready", data: candidates },
        scheduleChanges: {
          status: "ready",
          data: { requests: [], creation: { blockedReason: null, teams: [], scopes: [] } },
        },
        providerSync: null,
        access: { homeCanPropose: true, awayCanPropose: true, canApproveResults: true },
        teamSelections: {
          home: { status: "forbidden" },
          away: { status: "forbidden" },
        },
        operatorSelection: { status: "ready", data: operatorDossier },
      });
    renderApp(ROUTE);

    expect(
      await screen.findByRole("heading", { name: "Revisión de la organización" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Selección oficial" })).toBeNull();
  });
});
