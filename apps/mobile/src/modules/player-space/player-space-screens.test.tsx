import { AppState, Linking, Share, type AppStateStatus } from "react-native";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  ExploreCompetitionDto,
  ListAccessibleCompetitionsResponse,
  PlayerRecentProviderMatchDto,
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
  yellowCards: null,
  redCards: 1,
  passAttempts: 0,
  passesMade: 0,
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
    "/players/me/next-encounter": json({ encounter: null }),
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
  vi.unstubAllEnvs();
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
    await user.click(screen.getByRole("button", { name: "Mis torneos" }));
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
  it.each([
    ["forward", "Ataque"],
    ["midfielder", "Medio"],
    ["defender", "Defensa"],
    ["goalkeeper", "Portero"],
  ])("localizes the EA position %s in the summary and lineup", async (position, label) => {
    const api = playerApi();
    const user = userEvent.setup();
    const appearance = { ...ownLine, position, goals: 0, assists: 0 };
    api.routes["/players/me/recent-matches/ea-clubs/ea-1"] = json({
      status: "ready",
      match: {
        ...lastMatch,
        appearance,
        match: { ...lastMatch.match, players: [appearance, rivalLine] },
      },
    });
    renderApp("/player/matches/ea-clubs/ea-1");
    expect(await screen.findByText("Comparación de equipos")).toBeInTheDocument();
    expect(screen.getByText(label)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Jugadores" }));
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("announces both clubs and an interrupted away loss without claiming a win", async () => {
    const api = playerApi();
    const { home, away, metadata } = lastMatch.match;
    api.routes["/players/me/recent-matches"] = json({
      status: "ready",
      matches: [
        {
          kind: "not_played",
          listedExternalClubId: home.externalClubId,
          listedMvpDisplayName: null,
          match: {
            ...lastMatch.match,
            home: { ...away, goals: 4 },
            away: { ...home, goals: 0 },
            metadata: { ...metadata, wasDisconnected: true },
          },
        } satisfies PlayerRecentProviderMatchDto,
      ],
    });
    renderApp("/player/matches");

    const row = await screen.findByRole("button", { name: /Derrota 0–4/ });
    expect(row).not.toHaveAccessibleName(/Ganado|Victoria/);
    expect(row).toHaveAccessibleName(
      /Cuervos FC1 contra MADERAS FC.*Partido interrumpido.*No jugaste/,
    );
  });

  it("lists the club's matches from its side and opens the match detail", async () => {
    const api = playerApi();
    const user = userEvent.setup();
    renderApp("/player/matches");

    expect(await screen.findByRole("heading", { name: "Mis partidos" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Partidos" })).toHaveAttribute("aria-selected", "true");
    const row = await screen.findByRole("button", { name: /MADERAS FC/ });
    expect(row).toHaveAccessibleName(/Victoria 6–0/);
    expect(row).toHaveTextContent(/6\s*–\s*0/);
    expect(api.requests.some((request) => request.path === "/players/me/recent-matches")).toBe(
      true,
    );

    await user.click(row);

    expect(currentLocation()?.pathname).toBe("/player/matches/ea-clubs/ea-1");
    expect(await screen.findByText("Comparación de equipos")).toBeInTheDocument();
    expect(screen.getByText("MVP")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Precisión de pase: Cuervos FC1 67 %, MADERAS FC —"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Datos" }));
    expect(await screen.findByText("Tu partido · MVP")).toBeInTheDocument();
    expect(screen.getByLabelText("Asistencias: 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Paradas: —")).toBeInTheDocument();
    expect(screen.getByLabelText("Goles: Cuervos FC1 6, MADERAS FC 0")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Tarjetas rojas: Cuervos FC1 0, MADERAS FC 1"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Tarjetas amarillas: Cuervos FC1 0, MADERAS FC —"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Asistencias: Cuervos FC1 1, MADERAS FC 1")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Defensa" }));
    expect(screen.queryByLabelText(/^Goles: Cuervos/)).toBeNull();
    expect(screen.getByLabelText("Goles: 0")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Tarjetas rojas: Cuervos FC1 0, MADERAS FC 1"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Pase" }));
    expect(
      screen.getByLabelText("Precisión de pase: Cuervos FC1 67 %, MADERAS FC —"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Tarjetas rojas:/)).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Ataque" }));
    expect(screen.getByLabelText("Asistencias: Cuervos FC1 1, MADERAS FC 1")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Precisión de pase:/)).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Todo" }));
    expect(screen.getByLabelText(/^Tarjetas amarillas:/)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Jugadores" }));
    expect(screen.queryByText("rival9")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cuervos FC1" }));
    await user.click(screen.getByRole("button", { name: "MADERAS FC" }));
    expect(screen.getByText("rival9")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver plantilla completa" }));
    expect(screen.getByText(ownLine.displayName)).toBeInTheDocument();
    expect(screen.getByText("rival9")).toBeInTheDocument();

    const share = vi.spyOn(Share, "share").mockResolvedValue({ action: Share.dismissedAction });
    await user.click(screen.getByRole("button", { name: "Compartir partido" }));
    expect(share).toHaveBeenCalledWith({ message: "Cuervos FC1 6–0 MADERAS FC" });

    await user.click(screen.getByRole("button", { name: "Atrás" }));
    expect(currentLocation()?.pathname).toBe("/player/matches");
  });

  it("shows the clubs' comparison without personal stats when I did not play", async () => {
    const api = playerApi();
    api.routes["/players/me/recent-matches/ea-clubs/ea-1"] = json({
      status: "ready",
      match: {
        kind: "not_played",
        listedExternalClubId: lastMatch.listedExternalClubId,
        match: { ...lastMatch.match, players: [rivalLine] },
      },
    });
    renderApp("/player/matches/ea-clubs/ea-1");
    expect(await screen.findByText("No jugaste")).toBeInTheDocument();
    expect(screen.getByLabelText("Goles: Cuervos FC1 6, MADERAS FC 0")).toBeInTheDocument();
    expect(screen.queryByText(/Tu partido/)).toBeNull();
    expect(screen.queryByLabelText(/^Paradas:/)).toBeNull();
  });

  it("says when a match type has none and returns to every match", async () => {
    playerApi();
    const user = userEvent.setup();
    renderApp("/player/matches");

    await screen.findByRole("button", { name: /MADERAS FC/ });
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(screen.getByRole("tab", { name: "Amistosos" }));

    expect(await screen.findByText("No hay amistosos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /MADERAS FC/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(await screen.findByRole("button", { name: /MADERAS FC/ })).toBeInTheDocument();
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

    expect(await screen.findByRole("button", { name: "Iniciar sesión" })).toBeInTheDocument();
    expect(await getSession()).toBeNull();
  });
});

describe("Mis estadísticas", () => {
  it("keeps the recent period from Home while statistics load and replaces it with fresh dates", async () => {
    const api = playerApi();
    const user = userEvent.setup();
    const result = (end: string) => ({
      status: "ready",
      profile: {
        ...gameProfile,
        sampleSize: 2,
        evolution: ["2026-12-12", end].map((day) => ({
          occurredAt: day + "T17:00:00Z",
          rating: 8,
          outcome: "win",
        })),
      },
    });
    api.routes["/players/me/game-profile"] = json(result("2026-12-25"));
    api.routes["/players/me/roster-invitations"] = json({ invitations: [] });
    renderApp("/player", { queryClient: createMobileQueryClient() });
    const link = await screen.findByRole("button", { name: "Ver mis estadísticas" });
    const pending = Promise.withResolvers<Response>();
    api.routes["/players/me/game-profile"] = () => pending.promise;
    await user.click(link);
    await screen.findByText("Actualizando…");
    expect(await screen.findByText("12 – 25 dic")).toBeInTheDocument();
    pending.resolve(Response.json(result("2026-12-26")));
    expect(await screen.findByText("12 – 26 dic")).toBeInTheDocument();

    const otherClub = Promise.withResolvers<Response>();
    api.routes["/players/me/game-profile"] = () => otherClub.promise;
    act(() => rememberPersonalClub("club-maderas"));
    await screen.findByText("Actualizando…");
    expect(screen.getByText("Reciente")).toBeInTheDocument();
    otherClub.resolve(Response.json(result("2026-12-27")));
    expect(await screen.findByText("12 – 27 dic")).toBeInTheDocument();
  });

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

  it("opens game account management directly when the club is no longer linked", async () => {
    const api = playerApi();
    api.routes["/players/me/game-profile"] = json({ status: "needs_club" });
    renderApp("/player/statistics");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Cuentas de juego" }));
    expect(currentLocation()?.pathname).toBe("/player/game-accounts");
    expect(await screen.findByRole("button", { name: /^davos282/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Añadir cuenta" })).toBeInTheDocument();
  });

  it("withdraws the club summary when the association is lost and offers another club", async () => {
    const api = playerApi();
    const client = createTestMobileQueryClient();
    renderApp("/player/statistics", { queryClient: client });
    await screen.findByLabelText("MVP: 1");
    api.routes["/players/me/game-profile"] = () =>
      Response.json(
        {
          code: "api.validation_error",
          messageKey: "errors.api.validation_error",
          details: {
            issues: [
              {
                code: "custom",
                path: ["externalClubId"],
                message: "externalClubId must match an associated club",
              },
            ],
          },
        },
        { status: 400 },
      );
    await act(async () => {
      await client.invalidateQueries();
    });
    expect(await screen.findByText("Club sin asociar")).toBeInTheDocument();
    expect(screen.queryByLabelText("MVP: 1")).toBeNull();
    expect(screen.queryByRole("button", { name: "Periodo" })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Elegir otro club" }));
    expect(await screen.findByRole("button", { name: /MADERAS FC/ })).toBeInTheDocument();
  });

  it("keeps available appearances when EA omits a lineup and clears the warning on recovery", async () => {
    const api = playerApi();
    api.routes["/players/me/plan"] = json({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    let missing = true;
    api.routes["/players/me/game-profile"] = (url) =>
      Response.json({
        status: "ready",
        profile: {
          ...gameProfile,
          attributes: [{ category: "attack", score: 85, components: [] }],
          summary: {
            ...gameProfile.summary,
            partial: { ...gameProfile.summary.partial, rating: missing, assists: missing },
          },
        },
        insights: url.searchParams.has("includeInsights")
          ? missing
            ? { status: "partial", reason: "missing_lineup" }
            : { status: "insufficient", count: 1 }
          : undefined,
      });
    renderApp("/player/statistics");
    expect(await screen.findByText("Faltan alineaciones de EA")).toBeInTheDocument();
    expect(screen.getByLabelText("MVP: 1")).toBeInTheDocument();
    expect(screen.getByText("Balance")).toBeInTheDocument();
    expect(screen.queryByText(/^Media /)).toBeNull();
    expect(screen.queryByText("1 por partido")).toBeNull();
    expect(screen.getByText("0 por partido")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Ver atributos" }));
    expect(screen.getByRole("list", { name: "Atributos" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Resumen" }));
    missing = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByText("Faltan alineaciones de EA")).toBeNull());
    await userEvent.setup().click(screen.getByRole("tab", { name: "Resumen" }));
    expect(screen.getByText("1 por partido")).toBeInTheDocument();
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

  it("offers club matches and a way to add the missing EA ID", async () => {
    const api = playerApi();
    api.routes["/players/me/game-profile"] = json({ status: "needs_game_account" });
    const user = userEvent.setup();
    renderApp("/player/statistics");

    expect(
      await screen.findByRole("button", { name: "Ver partidos del club" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Añadir mi ID" }));
    expect(currentLocation()?.pathname).toBe("/player/game-accounts");
    expect(await screen.findByRole("button", { name: /^davos282/ })).toBeInTheDocument();
  });
});

describe("Mis competiciones y Explorar", () => {
  it.each([
    { permissions: ["encounters.read"], section: "fixture" },
    { permissions: ["competitions.read"], section: "fixture" },
    { permissions: ["competitions.read", "statistics.read"], section: "standings" },
  ])("opens the permitted $section from Ver torneo", async ({ permissions, section }) => {
    const api = playerApi();
    api.routes["/authorization/effective-access"] = json({
      actorId: "actor-1",
      scope: { organizationId: liga.organizationId, competitionId: liga.id },
      roles: [],
      permissions: permissions.map((permission) => ({
        permission,
        allowed: true,
        decidedAt: "competition",
      })),
    });
    const user = userEvent.setup();
    renderApp("/player/competitions");
    await user.click(await screen.findByRole("button", { name: "Ver torneo" }));
    await waitFor(() =>
      expect(currentLocation()?.pathname).toBe(
        `/orgs/org-1/competitions/competition-liga/${section}`,
      ),
    );
  });

  it("separates finished tournaments and excludes staff-only competitions", async () => {
    const api = playerApi();
    api.routes["/competitions/mine"] = json({
      competitions: [
        ...competitions.competitions,
        { role: "staff", competition: { ...liga, id: "staff", name: "Solo staff" } },
        {
          role: "player",
          competition: { ...liga, id: "past", name: "Liga anterior", status: "finished" },
        },
      ],
    });
    const next = snapshot().nextEncounter;
    if (next.kind === "ready") api.routes["/players/me/next-encounter"] = json(next.data);
    const user = userEvent.setup();
    renderApp("/player/competitions");
    expect(await screen.findByRole("button", { name: "Liga Futrob" })).toBeInTheDocument();
    expect(screen.queryByText("Solo staff")).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Finalizados" }));
    expect(screen.getByText("Liga anterior")).toBeInTheDocument();
    expect(screen.queryByText("Liga Futrob")).toBeNull();
  });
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

  it("keeps tournament discovery in player mode even for an organizer", async () => {
    const api = playerApi();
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
    expect(await screen.findByLabelText("Organizador: Liga Sur")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Gestionar" })).toBeNull();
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
    api.routes["/players/me"] = json({
      ...profile,
      externalClubs: profile.externalClubs.map((club) => ({ ...club, platform: "playstation" })),
    });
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
    expect(maderas).toHaveTextContent("PlayStation");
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
  it("searches the same club again after the search failed", async () => {
    const api = playerApi();
    const club = {
      providerKey: "ea-clubs",
      externalClubId: "club-tigres",
      name: "Tigres FC",
      platform: "common-gen5",
      gameEdition: "fc27",
      imageUrl: null,
    };
    const search = vi
      .fn(() => Response.json({ clubs: [club] }))
      .mockImplementationOnce(() => apiError(503));
    api.routes["/game-data/clubs/search"] = search;
    const user = userEvent.setup();
    renderApp("/player/ea-clubs");

    await user.click(await screen.findByRole("button", { name: "Añadir club" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Nombre del club"), "Tigres");
    await user.click(dialog.getByRole("button", { name: "Buscar" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("No pudimos buscar clubes");

    await user.click(dialog.getByRole("button", { name: "Buscar" }));
    expect(await dialog.findByRole("button", { name: /^Tigres FC/ })).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(2);
  });

  it("lists the player's secondary destinations", async () => {
    playerApi();
    const user = userEvent.setup();
    renderApp("/player/more");

    await user.click(await screen.findByRole("button", { name: /^Explorar competiciones/ }));
    expect(currentLocation()?.pathname).toBe("/player/explore");
  });
});

it("opens the matching EA appearance from Evolution and keeps the free summary accessible", async () => {
  const api = playerApi();
  api.routes["/players/me/game-profile"] = json({
    status: "ready",
    profile: {
      ...gameProfile,
      attributes: [
        { category: "attack", score: 85, components: [] },
        { category: "pass", score: 80, components: [] },
        { category: "defense", score: 67, components: [] },
        { category: "discipline", score: 90, components: [] },
        { category: "impact", score: 74, components: [] },
      ],
    },
  });
  const user = userEvent.setup();
  renderApp("/player/statistics");
  expect(await screen.findByRole("tab", { name: "Evolución" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await user.click(screen.getByRole("tab", { name: "Resumen" }));
  expect(screen.getByLabelText(/^Goles: 0(?:,|$)/)).toBeInTheDocument();
  await user.click(screen.getByRole("tab", { name: "Atributos" }));
  const attributes = within(screen.getByRole("list", { name: "Atributos" }));
  expect(attributes.getByText("Ataque")).toBeInTheDocument();
  expect(attributes.getByText("85")).toBeInTheDocument();
  expect(screen.getByText("Tu atributo más alto")).toBeInTheDocument();
  await user.click(screen.getByRole("tab", { name: "Evolución" }));
  await user.click(await screen.findByRole("button", { name: "Ver mi partido" }));
  expect(await screen.findByText("Comparación de equipos")).toBeInTheDocument();
  await user.click(screen.getByRole("tab", { name: "Datos" }));
  expect(await screen.findByText("Tu partido · MVP")).toBeInTheDocument();
});

it("shows sample chemistry from a Free profile and returns to that profile", async () => {
  playerApi();
  const user = userEvent.setup();
  renderApp("/player/more");
  await user.click(await screen.findByRole("button", { name: "Free · Descubre Player Plus" }));
  expect(screen.getByText("Datos de ejemplo")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Seguir con Free" }));
  await user.click(await screen.findByRole("button", { name: "Free · Descubre Player Plus" }));
  await user.click(screen.getByRole("button", { name: "Qué incluye Player Plus" }));
  await user.click(screen.getByRole("button", { name: "Volver a mi perfil" }));
  expect(await screen.findByRole("heading", { name: "Mi perfil" })).toBeInTheDocument();
});

it("opens Google Play management from a Free profile during a subscription pause", async () => {
  vi.stubGlobal("__DEV__", true);
  vi.stubEnv("EXPO_PUBLIC_REVENUECAT_TEST_API_KEY", "test_fixture");
  const api = playerApi();
  api.routes["/players/me/plan"] = json({
    active: false,
    personal: false,
    eligible: false,
    optedIn: false,
    pausedStore: "play_store",
  });
  api.routes["/players/me/plan/store"] = json({
    active: false,
    canPurchase: false,
    sandbox: true,
    appUserId: "customer",
    pausedStore: "play_store",
  });
  const open = vi.spyOn(Linking, "openURL").mockResolvedValue(true);
  const user = userEvent.setup();
  renderApp("/player/more");
  await user.click(await screen.findByRole("button", { name: "Gestionar suscripción" }));
  await waitFor(() =>
    expect(open).toHaveBeenCalledWith("https://play.google.com/store/account/subscriptions"),
  );
  expect(screen.getByText("Free")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Free · Descubre Player Plus" })).toBeNull();
});
