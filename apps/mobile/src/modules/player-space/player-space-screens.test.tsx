import { AppState, type AppStateStatus } from "react-native";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  ExploreCompetitionDto,
  ListAccessibleCompetitionsResponse,
} from "@futrob/api-contracts";
import * as SecureStore from "expo-secure-store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { rememberPersonalClub } from "@/modules/navigation/personal-club";
import {
  createMobileQueryClient,
  createTestMobileQueryClient,
} from "@/modules/query/create-query-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import {
  getSessionGeneration,
  clearSession,
  getSession,
  saveSession,
} from "@/modules/identity/session-store";
import {
  gameProfile,
  lastMatch,
  profile,
  snapshot,
} from "@/modules/player-home/player-home.fixtures";
import { mockAppState } from "../../../test/app-state";
import { currentLocation } from "../../../test/expo-router";
import { apiError, installFakeApi } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";

const competitions = (() => {
  const source = snapshot().competitions;
  if (source.kind !== "ready") throw new Error("Fixture competitions must be ready");
  return source.data;
})() satisfies ListAccessibleCompetitionsResponse;

const liga = competitions.competitions[0]!.competition;

const explored: ExploreCompetitionDto = {
  competition: { ...liga, id: "competition-copa", name: "Copa Norte", status: "registration" },
  organization: { id: "org-2", name: "Liga Sur" },
  approvedTeamCount: 3,
};

const ownLine = (() => {
  if (lastMatch.kind !== "played") throw new Error("Fixture match must be played");
  return lastMatch.appearance;
})();

const rivalLine = {
  ...ownLine,
  externalPlayerId: "rival-9",
  displayName: "rival9",
  externalClubId: "club-maderas",
  isMvp: false,
  rating: 6.1,
};

const json = (data: unknown) => () => Response.json(data);

function playerApi() {
  return installFakeApi({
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
    "/organizations/mine": json({ memberships: [] }),
    "/authorization/effective-access": json({
      actorId: "actor-1",
      scope: {},
      roles: [],
      permissions: [],
    }),
    "/players/me": json(profile),
    "/players/me/recent-matches": json({ status: "ready", matches: [lastMatch] }),
    "/players/me/recent-matches/ea-clubs/ea-1": json({
      status: "ready",
      match: {
        ...lastMatch,
        match: { ...lastMatch.match, players: [ownLine, rivalLine] },
      },
    }),
    "/players/me/plan": json({ active: false, personal: false, eligible: false, optedIn: false }),
    "/players/me/game-profile": json({ status: "ready", profile: gameProfile }),
    "/competitions/mine": json(competitions),
    "/competitions/explore": json({ items: [explored], total: 1, nextCursor: null }),
    "/competitions/explore/competition-copa": json(explored),
  });
}

beforeEach(async () => {
  await saveSession({
    token: "session-token",
    user: { id: "actor-1", name: "Davos", email: "davos@example.com" },
  });
});

afterEach(async () => {
  cleanupApp();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await clearSession();
  await SecureStore.deleteItemAsync("futrob.mobile.language");
  vi.unstubAllGlobals();
});

describe("a player of manual competitions alone", () => {
  function manualPlayerApi() {
    const api = playerApi();
    api.routes["/players/me"] = json({ ...profile, gameAccounts: [], externalClubs: [] });
    api.routes["/competitions/mine"] = json({
      competitions: competitions.competitions.map((entry) => ({
        ...entry,
        competition: { ...entry.competition, resultSource: "manual" },
      })),
    } satisfies ListAccessibleCompetitionsResponse);
    return api;
  }

  it("sees official figures, with what nobody measured as unavailable, not zero", async () => {
    const api = manualPlayerApi();
    const { totals, averages } = gameProfile.summary;
    api.routes["/players/me/statistics"] = () => apiError(503);
    const user = userEvent.setup();
    renderApp("/player/statistics");
    expect(await screen.findByText("No pudimos cargar tus estadísticas")).toBeInTheDocument();

    api.routes["/players/me/statistics"] = json({
      statistics: {
        playerProfileId: "profile-1",
        matchesPlayed: 2,
        minutes: 0,
        totals: { ...totals, goals: 3, shots: 0, rating: 0 },
        averages: { ...averages, rating: null },
        per90: { ...averages, rating: null },
        partial: gameProfile.summary.partial,
        unavailableMetrics: ["minutes", "shots", "rating"],
        sourceRevisionMax: 1,
        updatedAt: "2026-09-17T02:00:00.000Z",
      },
    });
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByLabelText("Goles: 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Tiros: —, No disponible")).toBeInTheDocument();
    expect(screen.getByLabelText("Rating promedio: —, No disponible")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clubes EA" })).toBeNull();
  });

  it("is told there are no official figures yet, not to link a club", async () => {
    manualPlayerApi().routes["/players/me/statistics"] = json({ statistics: null });
    renderApp("/player/statistics");
    expect(await screen.findByText("Aún no tienes estadísticas oficiales")).toBeInTheDocument();
    expect(screen.queryByText("Asocia un club para reconocer tus partidos")).toBeNull();
  });

  it("is sent from the empty EA matches to their competitions", async () => {
    manualPlayerApi();
    const user = userEvent.setup();
    renderApp("/player/matches");
    expect(await screen.findByText("Tus resultados se registran a mano")).toBeInTheDocument();
    expect(screen.queryByText("Asocia un club para ver tus partidos")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Mis competiciones" }));
    expect(await screen.findByText(/Resultados: Manual/)).toBeInTheDocument();
  });

  it("keeps the club prerequisite when the competitions cannot be checked", async () => {
    manualPlayerApi().routes["/competitions/mine"] = () => apiError(503);
    renderApp("/player/matches");
    expect(await screen.findByText("Asocia un club para ver tus partidos")).toBeInTheDocument();
  });

  it("keeps official statistics reachable after the player's manual competitions finish", async () => {
    const api = manualPlayerApi();
    const { totals, averages } = gameProfile.summary;
    api.routes["/competitions/mine"] = json({
      competitions: competitions.competitions.map((entry) => ({
        ...entry,
        competition: { ...entry.competition, resultSource: "manual", status: "finished" },
      })),
    } satisfies ListAccessibleCompetitionsResponse);
    api.routes["/players/me/statistics"] = json({
      statistics: {
        playerProfileId: "profile-1",
        matchesPlayed: 3,
        minutes: 0,
        totals: { ...totals, goals: 4, shots: 0, rating: 0 },
        averages: { ...averages, rating: null },
        per90: { ...averages, rating: null },
        partial: gameProfile.summary.partial,
        unavailableMetrics: ["minutes", "shots", "rating"],
        sourceRevisionMax: 1,
        updatedAt: "2026-09-17T02:00:00.000Z",
      },
    });
    renderApp("/player/statistics");
    expect(await screen.findByLabelText("Goles: 4")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clubes EA" })).toBeNull();
  });

  it("shows official manual statistics even when an EA club and account are linked with zero EA matches", async () => {
    const api = playerApi();
    const { totals, averages } = gameProfile.summary;
    api.routes["/competitions/mine"] = json({
      competitions: competitions.competitions.map((entry) => ({
        ...entry,
        competition: { ...entry.competition, resultSource: "manual" },
      })),
    } satisfies ListAccessibleCompetitionsResponse);
    api.routes["/players/me/game-profile"] = json({
      status: "ready",
      profile: {
        ...gameProfile,
        sampleSize: 0,
        evolution: [],
        summary: { ...gameProfile.summary, matchesPlayed: 0 },
      },
    });
    api.routes["/players/me/statistics"] = json({
      statistics: {
        playerProfileId: "profile-1",
        matchesPlayed: 2,
        minutes: 0,
        totals: { ...totals, goals: 5, shots: 0, rating: 0 },
        averages: { ...averages, rating: null },
        per90: { ...averages, rating: null },
        partial: gameProfile.summary.partial,
        unavailableMetrics: ["minutes", "shots", "rating"],
        sourceRevisionMax: 1,
        updatedAt: "2026-09-17T02:00:00.000Z",
      },
    });
    renderApp("/player/statistics");
    expect(await screen.findByLabelText("Goles: 5")).toBeInTheDocument();
    expect(screen.getByLabelText("Rating promedio: —, No disponible")).toBeInTheDocument();
  });
});

describe("Mis partidos", () => {
  it("lists the club's matches from its side and opens the match detail", async () => {
    const api = playerApi();
    const user = userEvent.setup();
    renderApp("/player/matches");

    expect(await screen.findByRole("heading", { name: "Mis partidos" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Partidos" })).toHaveAttribute("aria-selected", "true");
    const row = await screen.findByRole("button", { name: /^vs MADERAS FC/ });
    expect(row).toHaveTextContent("Victoria 6–0");
    expect(api.requests.some((request) => request.path === "/players/me/recent-matches")).toBe(
      true,
    );

    await user.click(row);

    expect(currentLocation()?.pathname).toBe("/player/matches/ea-clubs/ea-1");
    expect(await screen.findByText("Tu partido · MVP")).toBeInTheDocument();
    expect(screen.getByLabelText("Asistencias: 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Paradas: —")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Jugadores" }));
    expect(screen.getByText("rival9")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Atrás" }));
    expect(currentLocation()?.pathname).toBe("/player/matches");
  });

  it("says when a match type has none and returns to every match", async () => {
    playerApi();
    const user = userEvent.setup();
    renderApp("/player/matches");

    await screen.findByRole("button", { name: /^vs MADERAS FC/ });
    await user.click(screen.getByRole("tab", { name: "Amistosos" }));

    expect(await screen.findByText("No hay amistosos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^vs MADERAS FC/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(await screen.findByRole("button", { name: /^vs MADERAS FC/ })).toBeInTheDocument();
  });

  it("asks for a club when none is associated and links to Clubes EA", async () => {
    const api = playerApi();
    api.routes["/players/me"] = json({ ...profile, externalClubs: [] });
    const user = userEvent.setup();
    renderApp("/player/matches");

    expect(await screen.findByText("Asocia un club para ver tus partidos")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clubes EA" }));

    expect(currentLocation()?.pathname).toBe("/player/ea-clubs");
    expect(await screen.findByText("Sin clubes asociados")).toBeInTheDocument();
  });

  it("says a match left EA's recent window instead of showing an empty match", async () => {
    const api = playerApi();
    api.routes["/players/me/recent-matches/ea-clubs/ea-1"] = json({ status: "not_found" });
    renderApp("/player/matches/ea-clubs/ea-1");

    expect(await screen.findByText("Partido no disponible")).toBeInTheDocument();
  });

  it("clears the session and shows login when the matches answer 401", async () => {
    const api = playerApi();
    api.routes["/players/me/recent-matches"] = () => apiError(401);
    renderApp("/player/matches");

    expect(await screen.findByText("Bienvenido de nuevo")).toBeInTheDocument();
    expect(await getSession()).toBeNull();
  });
});

describe("Mis estadísticas", () => {
  it("refreshes a free profile after a grant and hides comparisons on revocation", async () => {
    const listeners = new Set<(state: AppStateStatus) => void>();
    vi.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
      listeners.add(listener);
      return {
        remove: () => {
          listeners.delete(listener);
        },
      };
    });
    const api = playerApi();
    renderApp("/player/statistics");
    expect(await screen.findByLabelText("MVP: 1")).toBeInTheDocument();
    expect(screen.queryByText(/Player Plus · Últimos/)).toBeNull();
    api.routes["/players/me/plan"] = json({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    api.routes["/players/me/game-profile"] = json({
      status: "ready",
      profile: gameProfile,
      insights: { status: "partial" },
    });
    act(() => {
      for (const listener of [...listeners]) listener("active");
    });
    expect(await screen.findByText(/Player Plus · Últimos/)).toBeInTheDocument();
    api.routes["/players/me/plan"] = json({
      active: false,
      personal: false,
      eligible: false,
      optedIn: false,
    });
    act(() => {
      for (const listener of [...listeners]) listener("active");
    });
    await waitFor(() => expect(screen.queryByText(/Player Plus · Últimos/)).toBeNull());
    expect(await screen.findByLabelText("MVP: 1")).toBeInTheDocument();
  });

  it("keeps free statistics and retries Plus separately after a failed comparison", async () => {
    const api = playerApi();
    const user = userEvent.setup();
    let grant!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      grant = resolve;
    });
    api.routes["/players/me/plan"] = () => pending;
    renderApp("/player/statistics");
    await screen.findByLabelText("MVP: 1");
    api.routes["/players/me/game-profile"] = async () => {
      throw new Error("offline");
    };
    grant(Response.json({ active: true, personal: true, eligible: false, optedIn: false }));
    const retry = await screen.findByRole("button", { name: "Reintentar" });
    expect(screen.getByLabelText("MVP: 1")).toBeInTheDocument();
    api.routes["/players/me/game-profile"] = json({
      status: "ready",
      profile: gameProfile,
      insights: { status: "partial" },
    });
    await user.click(retry);
    expect(await screen.findByText(/Player Plus · Últimos/)).toBeInTheDocument();
  });

  it("loads the new club's basic statistics after a comparison failure", async () => {
    const api = playerApi();
    api.routes["/players/me/plan"] = json({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    api.routes["/players/me/game-profile"] = (url) => {
      const next = url.searchParams.get("externalClubId") === "club-maderas";
      if (next && url.searchParams.has("includeInsights"))
        return Response.json({ code: "api.unavailable" }, { status: 503 });
      return Response.json(
        next
          ? {
              status: "ready",
              profile: {
                ...gameProfile,
                identity: { ...gameProfile.identity, displayName: "New club" },
              },
            }
          : { status: "ready", profile: gameProfile, insights: { status: "partial" } },
      );
    };
    renderApp("/player/statistics");
    await screen.findByText(/Player Plus · Últimos/);
    act(() => rememberPersonalClub("club-maderas"));
    await screen.findByRole("button", { name: "Reintentar" });
    expect(await screen.findByText("New club")).toBeInTheDocument();
    expect(screen.queryByText(/Player Plus · Últimos/)).toBeNull();
  });

  it("shows partial coverage when EA returns no appearances", async () => {
    const api = playerApi();
    api.routes["/players/me/plan"] = json({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    const empty = {
      ...gameProfile,
      sampleSize: 0,
      evolution: [],
      summary: { ...gameProfile.summary, matchesPlayed: 0 },
    };
    api.routes["/players/me/game-profile"] = (url) =>
      Response.json(
        url.searchParams.has("includeInsights")
          ? { status: "ready", profile: empty, insights: { status: "partial" } }
          : { status: "ready", profile: empty },
      );
    renderApp("/player/statistics");
    expect(await screen.findByText("EA devolvió datos incompletos.")).toBeInTheDocument();
  });

  it("keeps current Plus statistics on a failed refresh but drops them on denial", async () => {
    const api = playerApi();
    const queryClient = createTestMobileQueryClient();
    api.routes["/players/me/plan"] = json({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    api.routes["/players/me/game-profile"] = (url) =>
      Response.json(
        url.searchParams.has("includeInsights")
          ? { status: "ready", profile: gameProfile, insights: { status: "partial" } }
          : { status: "ready", profile: gameProfile },
      );
    renderApp("/player/statistics", { queryClient });
    await screen.findByText(/Player Plus · Últimos/);
    const queryKey = mobileQueryKeys.playerSpace(
      getSessionGeneration(),
      "game-profile",
      "club-cuervos",
      "free",
    );
    async function fail(status: number) {
      api.routes["/players/me/game-profile"] = () => apiError(status);
      await act(async () => {
        await queryClient.invalidateQueries({ queryKey, exact: true });
      });
      await waitFor(() =>
        expect(queryClient.getQueryState(queryKey)?.error).toMatchObject({ status }),
      );
    }
    await fail(503);
    expect(screen.getByText(/Player Plus · Últimos/)).toBeInTheDocument();
    expect(screen.getByLabelText("MVP: 1")).toBeInTheDocument();
    await fail(403);
    await waitFor(() => expect(screen.queryByText(/Player Plus · Últimos/)).toBeNull());
    expect(screen.queryByLabelText("MVP: 1")).toBeNull();
  });

  it("shows the EA profile of the selected club while the plan read is pending", async () => {
    const api = playerApi();
    api.routes["/players/me/plan"] = () => new Promise(() => undefined);
    renderApp("/player/statistics");

    expect(await screen.findByRole("heading", { name: "Mis estadísticas" })).toBeInTheDocument();
    expect(await screen.findByLabelText("MVP: 1")).toBeInTheDocument();
  });

  it("asks for a game account and links to Cuentas de juego", async () => {
    const api = playerApi();
    api.routes["/players/me/game-profile"] = json({ status: "needs_game_account" });
    const user = userEvent.setup();
    renderApp("/player/statistics");

    await user.click(await screen.findByRole("button", { name: "Cuentas de juego" }));
    expect(currentLocation()?.pathname).toBe("/player/game-accounts");
    expect(await screen.findByRole("button", { name: /^davos282/ })).toBeInTheDocument();
  });
});

describe("Mis competiciones y Explorar", () => {
  it("lists the team's competitions and opens one in its context", async () => {
    playerApi();
    const user = userEvent.setup();
    renderApp("/player/competitions");

    await user.click(await screen.findByRole("button", { name: /^Liga Futrob/ }));
    expect(currentLocation()?.pathname).toBe("/orgs/org-1/competitions/competition-liga");
  });

  it("offers Explorar when the player is in no competition", async () => {
    const api = playerApi();
    api.routes["/competitions/mine"] = json({ competitions: [] });
    const user = userEvent.setup();
    renderApp("/player/competitions");

    expect(
      await screen.findByText("Tu club aún no participa en competiciones"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Explorar competiciones" }));
    expect(currentLocation()?.pathname).toBe("/player/explore");
    expect(await screen.findByRole("button", { name: /^Copa Norte/ })).toBeInTheDocument();
  });

  it("searches by name, says when nothing matches and clears the search", async () => {
    const api = playerApi();
    api.routes["/competitions/explore"] = (url) =>
      Response.json(
        url.searchParams.get("q")
          ? { items: [], total: 0, nextCursor: null }
          : { items: [explored], total: 1, nextCursor: null },
      );
    const user = userEvent.setup();
    renderApp("/player/explore");

    await screen.findByRole("button", { name: /^Copa Norte/ });
    await user.type(screen.getByLabelText("Buscar por nombre"), "Zeta");
    await user.click(screen.getByRole("button", { name: "Buscar" }));

    expect(await screen.findByText("No encontramos competiciones")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(await screen.findByRole("button", { name: /^Copa Norte/ })).toBeInTheDocument();
  });

  it.each([
    ["/player/explore", "/competitions/explore"],
    ["/player/explore/competition-copa", "/competitions/explore/competition-copa"],
  ])("reads %s again on return to the app only once it is stale", async (href, path) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T18:00:00.000Z") });
    const appStateChanged = mockAppState();
    const api = playerApi();
    const client = createMobileQueryClient();
    const reads = () => api.requests.filter((request) => request.path === path);
    const returnAt = async (time: string) => {
      act(() => appStateChanged("background"));
      vi.setSystemTime(new Date(time));
      act(() => appStateChanged("active"));
      await waitFor(() => expect(client.isFetching()).toBe(0));
    };
    renderApp(href, { queryClient: client });
    expect((await screen.findAllByText(explored.competition.name)).length).toBeGreaterThan(0);
    await waitFor(() => expect(client.isFetching()).toBe(0));

    await returnAt("2026-10-01T18:01:00.000Z");
    expect(reads()).toHaveLength(1);
    await returnAt("2026-10-01T18:04:00.000Z");
    expect(reads()).toHaveLength(2);
    client.clear();
  });

  it("shows an explored competition and lets its organizer manage it", async () => {
    const api = playerApi();
    const user = userEvent.setup();
    renderApp("/player/explore/competition-copa");

    expect(await screen.findByLabelText("Organizador: Liga Sur")).toBeInTheDocument();
    expect(screen.getByLabelText("Equipos inscritos: 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Gestionar" })).toBeNull();

    cleanupApp();
    api.routes["/organizations/mine"] = json({
      memberships: [
        {
          organizationId: "org-2",
          organizationName: "Liga Sur",
          organizationSlug: "liga-sur",
          organizationLogo: { kind: "monogram" },
          role: "organizer",
        },
      ],
    });
    renderApp("/player/explore/competition-copa");
    await user.click(await screen.findByRole("button", { name: "Gestionar" }));
    expect(currentLocation()?.pathname).toBe("/orgs/org-2/competitions/competition-copa");
  });
});

describe("Cuentas de juego y Clubes EA", () => {
  it("explains a conflict, then saves a new game account", async () => {
    const api = playerApi();
    const posted: unknown[] = [];
    let attempt = 0;
    api.routes["/players/me/game-accounts"] = async (_url, init) => {
      posted.push(JSON.parse(String(init?.body)));
      attempt += 1;
      return attempt === 1
        ? Response.json(
            { code: "teams.game_account_conflict", messageKey: "errors.conflict" },
            { status: 409 },
          )
        : Response.json({ profile: profile.profile, gameAccount: profile.gameAccounts[0] });
    };
    const user = userEvent.setup();
    renderApp("/player/game-accounts");

    await user.click(await screen.findByRole("button", { name: "Añadir cuenta" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Identificador de juego"), "davos-pc");
    await user.click(dialog.getByRole("button", { name: "PC" }));
    expect(dialog.queryByLabelText(/Edición/)).toBeNull();
    await user.click(dialog.getByRole("button", { name: "Guardar" }));

    expect(
      await dialog.findByText("Ya tienes una cuenta con ese identificador y plataforma."),
    ).toBeInTheDocument();
    expect(posted[0]).toEqual({ identifier: "davos-pc", platform: "pc", gameEdition: "fc27" });

    await user.click(dialog.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each([
    { label: "Anterior 1", id: "account-3", edition: "fc25" },
    { label: "Anterior 2", id: "account-1", edition: "fc26" },
    { label: "Actual", id: "account-2", edition: "fc27" },
  ])(
    "distinguishes and edits the $label account with the same platform and identifier",
    async ({ label, id, edition }) => {
      const api = playerApi();
      const historical = profile.gameAccounts[0]!;
      const current = { ...historical, id: "account-2", gameEdition: "fc27" };
      const oldest = { ...historical, id: "account-3", gameEdition: "fc25" };
      const gameAccounts = [historical, current, oldest];
      api.routes["/players/me"] = json({ ...profile, gameAccounts });
      let saved: unknown;
      api.routes[`/players/me/game-accounts/${id}`] = (_url, init) => {
        saved = JSON.parse(String(init?.body));
        return Response.json({
          profile: profile.profile,
          gameAccount: gameAccounts.find((account) => account.id === id),
        });
      };
      const user = userEvent.setup();
      renderApp("/player/game-accounts");
      const row = await screen.findByRole("button", {
        name: new RegExp(`davos282.*PlayStation.*${label}`),
      });
      expect(row).toHaveTextContent(label);
      await user.click(row);
      const dialog = within(await screen.findByRole("dialog"));
      await user.type(dialog.getByLabelText("Identificador de juego"), "a");
      await user.click(dialog.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(saved).toEqual({
        identifier: "davos282a",
        platform: "playstation",
        gameEdition: edition,
      });
    },
  );

  it("switches the personal club and associates a club found in EA", async () => {
    const api = playerApi();
    let associated: unknown;
    api.routes["/game-data/clubs/search"] = json({
      clubs: [
        {
          providerKey: "ea-clubs",
          externalClubId: "club-tigres",
          name: "Tigres FC",
          platform: "ps5",
          gameEdition: "fc27",
          imageUrl: null,
        },
      ],
    });
    api.routes["/players/me/external-club"] = async (_url, init) => {
      associated = JSON.parse(String(init?.body));
      return Response.json({
        profile: profile.profile,
        externalClub: { ...profile.externalClubs[0], externalClubId: "club-tigres" },
      });
    };
    const user = userEvent.setup();
    renderApp("/player/ea-clubs");

    const maderas = await screen.findByRole("button", { name: /^MADERAS FC/ });
    expect(screen.getByRole("button", { name: /^Cuervos FC1/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.click(maderas);
    expect(screen.getByRole("button", { name: /^MADERAS FC/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Añadir club" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Nombre del club"), "Tigres");
    await user.click(dialog.getByRole("button", { name: "Buscar" }));
    await user.click(await dialog.findByRole("button", { name: /^Tigres FC/ }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(associated).toEqual({
      providerKey: "ea-clubs",
      externalClubId: "club-tigres",
      platform: "ps5",
      gameEdition: "fc27",
      name: "Tigres FC",
      imageUrl: null,
    });
  });
});

describe("«Más» in the personal space", () => {
  it("lists the player's secondary destinations", async () => {
    playerApi();
    const user = userEvent.setup();
    renderApp("/player/more");

    await user.click(await screen.findByRole("button", { name: /^Explorar competiciones/ }));
    expect(currentLocation()?.pathname).toBe("/player/explore");
  });
});
