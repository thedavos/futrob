import { mockAppState } from "../../../test/app-state";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  CompetitionDraftDto,
  CompetitionTeamManagementDetailResponse,
  GetCurrentCompetitionFixtureResponse,
  MembershipSummaryDto,
} from "@futrob/api-contracts";
import * as SecureStore from "expo-secure-store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MOBILE_PERMISSION } from "@/modules/authorization/permissions";
import { clearSession, saveSession } from "@/modules/identity/session-store";
import { profile, snapshot } from "@/modules/player-home/player-home.fixtures";
import { currentLocation, setTestScreenFocused } from "../../../test/expo-router";
import { installFakeApi, type FakeRoute } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";

const competitions = (() => {
  const source = snapshot().competitions;
  if (source.kind !== "ready") throw new Error("Fixture competitions must be ready");
  return source.data;
})();

const membership: MembershipSummaryDto = {
  organizationId: "org-1",
  organizationName: "Liga Norte",
  organizationSlug: "liga-norte",
  organizationLogo: { kind: "monogram" },
  role: "organizer",
};

const COMPETITION = "/organizations/org-1/competitions/competition-liga";
const ROOT = "/orgs/org-1/competitions/competition-liga";
const at = "2026-10-01T18:00:00.000Z";

const json = (data: unknown) => () => Response.json(data);

const team = (id: string, name: string) => ({
  team: { id, organizationId: "org-1", name, createdAt: at },
  entry: {
    id: `entry-${id}`,
    organizationId: "org-1",
    competitionId: "competition-liga",
    teamId: id,
    status: "approved" as const,
    createdAt: at,
  },
  roster: { state: "open" as const, memberCount: 1, maxSize: 23, lockedAt: null },
  externalClub: null,
});

const rayo: CompetitionTeamManagementDetailResponse = {
  ...team("t1", "Rayo"),
  members: [
    {
      membership: {
        id: "m1",
        organizationId: "org-1",
        competitionId: "competition-liga",
        teamId: "t1",
        playerProfileId: "p1",
        gameAccountId: null,
        role: "captain",
        createdAt: at,
      },
      presentation: { displayName: "Ana", avatarUrl: null, gameAccount: null },
    },
  ],
};

const fixture: GetCurrentCompetitionFixtureResponse = {
  fixture: {
    id: "plan-1",
    revision: 1,
    status: "active",
    generationKey: "gen-1",
    organizationId: "org-1",
    competitionId: "competition-liga",
    rulesVersion: 1,
    generationVersion: 1,
    format: "league",
    timeZone: "America/Lima",
    homeAndAway: false,
    seed: ["t1", "t2"],
    stages: [
      {
        id: "league",
        kind: "league",
        order: 1,
        rounds: [
          {
            id: "md-1",
            stageId: "league",
            number: 1,
            scheduledStartAt: at,
            encounters: [
              {
                id: "e-1",
                stageId: "league",
                roundId: "md-1",
                order: 1,
                home: { kind: "team", teamId: "t1" },
                away: { kind: "team", teamId: "t2" },
                scheduledStartAt: "2026-10-02T21:30:00.000Z",
                officialMatchCount: 1,
                series: null,
              },
            ],
          },
        ],
      },
    ],
  },
  teams: [
    { teamId: "t1", name: "Rayo" },
    { teamId: "t2", name: "Norte" },
  ],
};

const rules: CompetitionDraftDto = {
  competition: {
    id: "competition-liga",
    organizationId: "org-1",
    name: "Liga",
    status: "published",
    modality: "fc-clubs",
    exploreListing: "listed",
    resultSource: "ea-clubs",
    manualPlayerStatsEnabled: false,
    gameEdition: "FC 26",
    platform: "pc",
    region: "south-america",
    timeZone: "America/Lima",
    format: "league",
    teams: { min: 4, max: null },
    schedule: { startsOn: null, endsOn: null },
    cover: { kind: "preset", preset: "league" },
    createdAt: at,
    updatedAt: at,
  },
  rules: {
    version: 1,
    regularStage: {
      officialMatchesPerEncounter: 1,
      resolutionMode: "independent_matches",
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      allowRescheduling: false,
      maxReschedulesPerTeam: null,
      minimumRescheduleNoticeHours: 24,
      rescheduleProposalExpiryHours: 12,
      rescheduleRequiresOpponentApproval: true,
      rescheduleRequiresOrganizerApproval: false,
    },
    knockoutStage: null,
    awayGoalsEnabled: false,
    maxRosterSize: null,
    rankingEligibility: null,
    createdAt: at,
  },
};

function competitionApi(allowed: readonly string[], routes: Record<string, FakeRoute> = {}) {
  return installFakeApi({
    "/identity/onboarding": json({
      completed: true,
      completedAt: "2026-09-01T00:00:00.000Z",
      version: 1,
      path: "organization",
      currentStep: null,
    }),
    "/identity/account/deletion": json({ deletion: { status: "active" }, blockers: [] }),
    "/organizations/post-auth-destination": json({
      destination: { kind: "organization", organizationId: "org-1" },
      memberships: [membership],
    }),
    "/organizations/mine": json({ memberships: [membership] }),
    "/competitions/mine": json(competitions),
    "/players/me": json(profile),
    "/authorization/effective-access": json({
      actorId: "actor-1",
      scope: { organizationId: "org-1", competitionId: "competition-liga" },
      roles: [],
      permissions: allowed.map((permission) => ({
        permission,
        allowed: true,
        decidedAt: "competition",
      })),
    }),
    [`${COMPETITION}/encounters`]: json({
      competition: { id: "competition-liga", name: "Liga", timeZone: "America/Lima" },
      encounters: [],
    }),
    ...routes,
  });
}

function standingsApi() {
  const row = (position: number, teamId: string, points: number) => ({
    position,
    teamId,
    played: 1,
    wins: points === 3 ? 1 : 0,
    draws: 0,
    losses: points === 3 ? 0 : 1,
    goalsFor: 1,
    goalsAgainst: 0,
    goalDifference: points === 3 ? 1 : -1,
    points,
    form: [],
  });
  const group = (groupId: string, label: string, rows: ReturnType<typeof row>[]) => ({
    stageId: "groups",
    stageKind: "groups" as const,
    stageOrder: 1,
    groupId,
    groupLabel: label,
    qualifyingSpots: 1,
    rows,
  });
  const tables = [
    group("g1", "A", [row(1, "t1", 3), row(2, "t2", 0)]),
    group("g2", "B", [row(1, "t3", 3), row(2, "t4", 0)]),
  ];
  return competitionApi([MOBILE_PERMISSION.competitionsRead, MOBILE_PERMISSION.statisticsRead], {
    [`${COMPETITION}/standings`]: json({
      standings: {
        competitionId: "competition-liga",
        organizationId: "org-1",
        formulaVersion: "points-gd-gf-v1",
        tables,
        rows: tables[0]!.rows,
        sourceRevisionMax: 1,
        updatedAt: at,
        playoffSpots: 1,
        swiss: null,
      },
    }),
    [`${COMPETITION}/team-management`]: json({
      items: [team("t1", "Rayo"), team("t2", "Norte"), team("t3", "Sur"), team("t4", "Este")],
      nextCursor: null,
    }),
  });
}

beforeEach(async () => {
  await saveSession({
    token: "session-token",
    user: { id: "actor-1", name: "Ana", email: "ana@example.com" },
  });
});

afterEach(async () => {
  cleanupApp();
  await clearSession();
  await SecureStore.deleteItemAsync("futrob.mobile.language");
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("competition read views", () => {
  it("opens only the team schedule without competition-wide encounter access and returns to it", async () => {
    const user = userEvent.setup();
    const api = competitionApi([MOBILE_PERMISSION.competitionsRead], {
      [`${COMPETITION}/encounters`]: json({
        competition: { id: "competition-liga", name: "Liga", timeZone: "America/Lima" },
        encounters: [
          {
            encounterId: "round:1:encounter:2",
            round: { id: "r1", number: 1, total: 3, stage: { id: "s1", kind: "league", order: 1 } },
            home: { teamId: "t1", name: "Rayo" },
            away: { teamId: "t2", name: "Norte" },
            scheduledStartAt: at,
            officialMatchCount: 2,
            resolutionMode: "aggregate_score",
            status: "awaiting_result",
            score: null,
            administrativeKind: null,
          },
        ],
      }),
      "/organizations/org-1/encounters/round%3A1%3Aencounter%3A2/match-center": () =>
        Response.json({}, { status: 404 }),
    });
    renderApp(`${ROOT}/fixture`);
    const row = await screen.findByRole("button", { name: /Rayo vs Norte/ });
    expect(screen.getByText(/1 oct 2026, 13:00/)).toBeTruthy();
    await user.click(row);
    expect(currentLocation()?.pathname).toBe(`${ROOT}/encounters/round%3A1%3Aencounter%3A2`);
    await screen.findByText("Enfrentamiento no disponible");
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(await screen.findByRole("button", { name: /Rayo vs Norte/ })).toBeTruthy();
    expect(api.requests.some(({ path }) => path.endsWith("/fixture"))).toBe(false);
  });

  it("shows only approved scores in the player calendar and opens the corresponding match", async () => {
    const game = {
      round: { id: "r1", number: 1, total: 3, stage: { id: "s1", kind: "league", order: 1 } },
      home: { teamId: "t1", name: "Rayo" },
      away: { teamId: "t2", name: "Norte" },
      scheduledStartAt: at,
      officialMatchCount: 1,
      resolutionMode: "independent_matches",
      administrativeKind: null,
    };
    competitionApi([MOBILE_PERMISSION.competitionsRead, MOBILE_PERMISSION.encountersRead], {
      [`${COMPETITION}/fixture`]: json(fixture),
      [`${COMPETITION}/encounters`]: json({
        competition: { id: "competition-liga", name: "Liga", timeZone: "America/Lima" },
        encounters: [
          {
            ...game,
            encounterId: "approved",
            status: "official",
            score: [{ homeGoals: 2, awayGoals: 1 }],
          },
          { ...game, encounterId: "pending", status: "awaiting_result", score: null },
          { ...game, encounterId: "unattributed", status: "official", score: null },
        ],
      }),
      "/organizations/org-1/encounters/approved/match-center": () =>
        Response.json({}, { status: 404 }),
    });
    renderApp(`${ROOT}/fixture`);
    const result = await screen.findByRole("button", { name: /Rayo · Norte.*2 – 1/ });
    expect(screen.queryByText("0 – 0")).toBeNull();
    await userEvent.setup().click(result);
    expect(currentLocation()?.pathname).toBe(`${ROOT}/encounters/approved`);
  });

  it("distinguishes an empty team schedule from a missing competition", async () => {
    competitionApi([MOBILE_PERMISSION.competitionsRead], {
      [`${COMPETITION}/encounters`]: json({
        competition: { id: "competition-liga", name: "Liga", timeZone: "America/Lima" },
        encounters: [],
      }),
    });
    renderApp(`${ROOT}/fixture`);
    expect(await screen.findByText("Aún no tienes enfrentamientos")).toBeTruthy();
  });

  it.each(["fixture", "bracket"])("does not read %s without access", async (view) => {
    const api = competitionApi([]);
    renderApp(`${ROOT}/${view}`);
    expect(await screen.findByText("No tienes acceso")).toBeTruthy();
    expect(api.requests.some(({ path }) => /\/(fixture|encounters)$/.test(path))).toBe(false);
  });

  it.each(["fixture", "bracket"])("shows the rescheduled encounter kickoff in %s", async (view) => {
    const user = userEvent.setup();
    competitionApi([MOBILE_PERMISSION.competitionsRead, MOBILE_PERMISSION.encountersRead], {
      "/organizations/org-1/encounters/e-1/match-center": () => Response.json({}, { status: 403 }),
      [`${COMPETITION}/fixture`]: json({
        ...fixture,
        fixture: {
          ...fixture.fixture,
          stages: fixture.fixture!.stages.map((stage) => ({ ...stage, kind: "knockout" })),
        },
      }),
    });
    renderApp(`${ROOT}/${view}`);

    expect(await screen.findByText("Rayo vs Norte")).toBeTruthy();
    expect(screen.getByText(/^Final ·/)).toBeTruthy();
    expect(screen.getByText(/2 oct 2026, 16:30/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Rayo vs Norte/ }));
    expect(currentLocation()?.pathname).toBe(`${ROOT}/encounters/e-1`);
    expect(await screen.findByText("Enfrentamiento no disponible")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(currentLocation()?.pathname).toBe(`${ROOT}/${view}`);
  });

  it("says there is no schedule yet instead of an empty list", async () => {
    competitionApi([MOBILE_PERMISSION.competitionsRead, MOBILE_PERMISSION.encountersRead], {
      [`${COMPETITION}/fixture`]: json({ fixture: null, teams: [] }),
    });
    renderApp(`${ROOT}/fixture`);

    expect(await screen.findByText("Aún no hay calendario")).toBeTruthy();
  });

  it("refuses the standings without statistics.read and never asks for them", async () => {
    const api = competitionApi([MOBILE_PERMISSION.competitionsRead]);
    renderApp(`${ROOT}/standings`);

    expect(await screen.findByText("No tienes acceso a la clasificación")).toBeTruthy();
    expect(api.requests.some((request) => request.path.endsWith("/standings"))).toBe(false);
  });

  it("refreshes the open table after approval elsewhere and stops on loss of access", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const path = `${COMPETITION}/standings`;
    const api = standingsApi();
    const reads = () => api.requests.filter((request) => request.path === path);
    const approved = api.routes[path]!;
    api.routes[path] = json({ standings: null });
    renderApp(`${ROOT}/standings`);
    expect(await screen.findByText("Aún no hay clasificación oficial")).toBeTruthy();

    api.routes[path] = approved;
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(reads()).toHaveLength(2);
    expect(await screen.findByLabelText(/Rayo: 3 puntos/)).toBeTruthy();

    api.routes[path] = () => Response.json({}, { status: 403 });
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(await screen.findByText("No tienes acceso a la clasificación")).toBeTruthy();
    expect(screen.queryByText("Rayo")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(reads()).toHaveLength(3);
  });

  it.each(["tab", "app"])(
    "pauses standings while the %s is hidden and checks once on return",
    async (surface) => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      const appStateChanged = mockAppState();
      const visible = (show: boolean) =>
        surface === "tab"
          ? setTestScreenFocused(show)
          : appStateChanged(show ? "active" : "background");
      const api = standingsApi();
      const reads = () => api.requests.filter((request) => request.path.endsWith("/standings"));
      const client = createMobileQueryClient();
      const route = renderApp(`${ROOT}/standings`, { queryClient: client });
      expect(await screen.findByText("Rayo")).toBeTruthy();

      await act(async () => visible(false));
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(reads()).toHaveLength(1);
      await act(async () => visible(true));
      await waitFor(() => expect(client.isFetching()).toBe(0));
      expect(reads()).toHaveLength(2);
      route.unmount();
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      expect(reads()).toHaveLength(2);
      client.clear();
    },
  );

  it("shows each group as its own table with its own cut (#359)", async () => {
    standingsApi();
    renderApp(`${ROOT}/standings`);

    expect(await screen.findByText("Grupo A")).toBeTruthy();
    expect(screen.getByText("Grupo B")).toBeTruthy();
    expect(screen.getAllByText("El primero clasifica")).toHaveLength(2);
    expect(await screen.findByText("Sur")).toBeTruthy();
  });

  it("opens a team's roster from the teams list", async () => {
    const user = userEvent.setup();
    competitionApi([MOBILE_PERMISSION.competitionsRead, MOBILE_PERMISSION.teamsRead], {
      [COMPETITION]: json(rules),
      [`${COMPETITION}/team-management`]: json({ items: [team("t1", "Rayo")], nextCursor: null }),
      [`${COMPETITION}/team-management/t1`]: json(rayo),
    });
    renderApp(`${ROOT}/teams`);

    await user.click(await screen.findByRole("button", { name: "Rayo" }));

    expect(currentLocation()?.pathname).toBe(`${ROOT}/teams/t1`);
    expect(await screen.findByText("Ana")).toBeTruthy();
    expect(screen.getByText("Capitán")).toBeTruthy();
    expect(await screen.findByText("Sin club EA vinculado")).toBeTruthy();
  });

  it("names the manual source in the rules and does not ask its teams for an EA club", async () => {
    const manual = {
      ...rules,
      competition: {
        ...rules.competition,
        resultSource: "manual",
        manualPlayerStatsEnabled: true,
      },
    } satisfies CompetitionDraftDto;
    const api = competitionApi([MOBILE_PERMISSION.competitionsRead, MOBILE_PERMISSION.teamsRead], {
      [COMPETITION]: json(manual),
      [`${COMPETITION}/team-management/t1`]: json(rayo),
    });
    renderApp(`${ROOT}/rules`);
    expect(await screen.findByLabelText("Fuente de resultados: Manual")).toBeTruthy();
    expect(screen.getByLabelText("Estadísticas de jugadores: Se registran")).toBeTruthy();
    cleanupApp();

    renderApp(`${ROOT}/teams/t1`);
    expect(await screen.findByText("Ana")).toBeTruthy();
    await waitFor(() =>
      expect(api.requests.filter(({ path }) => path === COMPETITION).length).toBeGreaterThan(1),
    );
    expect(screen.queryByText("Sin club EA vinculado")).toBeNull();
  });

  it("says a ranking its source cannot measure is unavailable, not empty", async () => {
    competitionApi([MOBILE_PERMISSION.competitionsRead, MOBILE_PERMISSION.statisticsRead], {
      [`${COMPETITION}/rankings`]: json({
        rankings: [],
        dataSource: {
          resultSource: "manual",
          unavailableMetrics: ["rating", "saves", "mvpAwards"],
          unavailableKinds: ["rating", "mvp", "goalkeeper"],
        },
      }),
    });
    const user = userEvent.setup();
    renderApp(`${ROOT}/rankings`);
    await user.click(await screen.findByRole("tab", { name: "Rating" }));
    expect(await screen.findByText("Rating: no disponible")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Goleadores" }));
    expect(await screen.findByText("Aún no hay rankings")).toBeTruthy();
    expect(screen.queryByText(/no disponible/)).toBeNull();
  });
});

for (const trigger of ["screen focus", "app active"] as const) {
  it(`refreshes stale competition data on ${trigger} without remounting`, async () => {
    const appStateChanged = mockAppState();
    const api = competitionApi(
      [MOBILE_PERMISSION.competitionsRead, MOBILE_PERMISSION.encountersRead],
      {
        [`${COMPETITION}/fixture`]: json(fixture),
      },
    );
    const client = createMobileQueryClient();
    renderApp(`${ROOT}/fixture`, { queryClient: client });
    expect(await screen.findByText("Rayo vs Norte")).toBeTruthy();
    await act(async () => {
      setTestScreenFocused(false);
      appStateChanged("background");
      await client.invalidateQueries({ refetchType: "none" });
    });
    api.routes[`${COMPETITION}/fixture`] = json({
      ...fixture,
      teams: [
        { teamId: "t1", name: "Sur" },
        { teamId: "t2", name: "Norte" },
      ],
    });
    await act(async () => {
      if (trigger === "screen focus") setTestScreenFocused(true);
      else appStateChanged("active");
    });
    expect(await screen.findByText("Sur vs Norte")).toBeTruthy();
    expect(api.requests.filter((request) => request.path.endsWith("/fixture"))).toHaveLength(2);
    await waitFor(() => expect(client.isFetching()).toBe(0));
    client.clear();
  });
}

it("keeps the rules for minutes when the app returns to the foreground", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) });
  const appStateChanged = mockAppState();
  const api = competitionApi([MOBILE_PERMISSION.competitionsRead], { [COMPETITION]: json(rules) });
  const client = createMobileQueryClient();
  const reads = () => api.requests.filter((request) => request.path === COMPETITION);
  const returnAt = async (time: string) => {
    act(() => appStateChanged("background"));
    vi.setSystemTime(new Date(time));
    act(() => appStateChanged("active"));
    await waitFor(() => expect(client.isFetching()).toBe(0));
  };
  renderApp(`${ROOT}/rules`, { queryClient: client });
  expect(await screen.findByText("Desde 4")).toBeTruthy();
  await waitFor(() => expect(client.isFetching()).toBe(0));

  await returnAt("2026-10-01T18:01:00.000Z");
  expect(reads()).toHaveLength(1);
  await returnAt("2026-10-01T18:04:00.000Z");
  expect(reads()).toHaveLength(2);
  client.clear();
});
