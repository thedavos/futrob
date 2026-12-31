import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { Linking } from "react-native";
import { WEB_ORIGIN } from "@/config/env";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  ListAccessibleCompetitionsResponse,
  NextEncounterDto,
  PlayerRecentProviderMatchDto,
} from "@futrob/api-contracts";
import * as SecureStore from "expo-secure-store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { clearSession, getSession, saveSession } from "@/modules/identity/session-store";
import { currentLocation, useRouter } from "../../../test/expo-router";
import { apiError, installFakeApi } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";
import { gameProfile, invitation, lastMatch, profile, snapshot } from "./player-home.fixtures";

const LANGUAGE_KEY = "futrob.mobile.language";
const fixtureKickoff = "jue, 1 oct, 21:00";
const fixtureKickoffEn = "Thu, Oct 1, 09:00 PM";

const competitions = (() => {
  const source = snapshot().competitions;
  if (source.kind !== "ready") throw new Error("Fixture competitions must be ready");
  return source.data;
})() satisfies ListAccessibleCompetitionsResponse;

const tigresFixture: NextEncounterDto = {
  encounterId: "encounter-1",
  competition: {
    id: "competition-liga",
    organizationId: "org-1",
    name: "Liga Futrob",
    timeZone: "America/Lima",
  },
  round: { number: 4, total: 10 },
  scheduledStartAt: "2026-10-02T02:00:00.000Z",
  officialMatchCount: 1,
  home: { teamId: "team-cuervos", name: "Cuervos FC1", externalClub: null },
  away: { teamId: "team-tigres", name: "Tigres FC", externalClub: null },
};

const maderasMatch: PlayerRecentProviderMatchDto = {
  ...lastMatch,
  listedExternalClubId: "club-maderas",
  match: {
    ...lastMatch.match,
    id: "match-maderas",
    home: { externalClubId: "club-maderas", name: "MADERAS FC", goals: 2, imageUrl: null },
    away: { externalClubId: "club-tigres", name: "Tigres FC", goals: 1, imageUrl: null },
  },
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
    "/players/me/recent-matches": (url) =>
      Response.json({
        status: "ready",
        matches: [
          url.searchParams.get("externalClubId") === "club-maderas" ? maderasMatch : lastMatch,
        ],
      }),
    "/players/me/game-profile": json({ status: "ready", profile: gameProfile }),
    "/competitions/mine": json(competitions),
    "/players/me/next-encounter": json({ encounter: tigresFixture }),
    "/players/me/roster-invitations": json({
      invitations: [
        invitation("invite-1", "pending"),
        invitation("invite-2", "pending"),
        invitation("invite-3", "accepted"),
      ],
    }),
  });
}

function expectLastMatch(score: string, title = "Último partido") {
  expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  expect(screen.getByLabelText(score)).toBeInTheDocument();
}

/** The card that a section heading titles. */
function section(title: string) {
  return within(screen.getByRole("heading", { name: title }).parentElement!);
}

beforeEach(async () => {
  await saveSession({
    token: "session-token",
    user: { id: "actor-1", name: "Davos", email: "davos@example.com" },
  });
});

afterEach(async () => {
  cleanupApp();
  await clearSession();
  await SecureStore.deleteItemAsync(LANGUAGE_KEY);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("player invitations", () => {
  it("validates competition links and opens the review without accepting the invitation", async () => {
    const api = playerApi();
    api.routes["/players/me/entry-invitations"] = json({ invitations: [] });
    const user = userEvent.setup();
    const open = vi.spyOn(Linking, "openURL").mockResolvedValue(true);
    renderApp("/player/invitations");
    await user.click(await screen.findByRole("button", { name: "Canjear código" }));
    const field = screen.getByLabelText("Código o enlace");
    const review = screen.getByRole("button", { name: "Revisar invitación" });
    await user.click(review);
    expect(screen.getByText("Comprueba el código o enlace de Futrob.")).toBeInTheDocument();
    await user.type(field, "https://example.org/entry-invitations/link/Ab_9-xyz");
    await user.click(review);
    expect(open).not.toHaveBeenCalled();
    await user.clear(field);
    const url = WEB_ORIGIN + "/entry-invitations/link/Ab_9-xyz";
    open.mockRejectedValueOnce(new Error("browser unavailable"));
    await user.type(field, "Ab_9-xyz");
    await user.click(review);
    expect(await screen.findByText("No se pudo abrir la invitación.")).toBeInTheDocument();
    expect(open).toHaveBeenCalledWith(url);
    await user.clear(field);
    await user.type(field, url);
    await user.click(review);
    expect(open).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenLastCalledWith(url);
  });

  it("separates incoming competition invites from resolved ones alongside team invites", async () => {
    const api = playerApi();
    const user = userEvent.setup();
    api.routes["/players/me/entry-invitations"] = json({
      invitations: ["pending", "declined"].map((status, index) => ({
        id: "invite-" + index,
        status,
        message: null,
        createdAt: "2026-10-01T00:00:00Z",
        expiresAt: null,
        competition: {
          id: "cup-" + index,
          organizationId: "org-1",
          name: index ? "Copa anterior" : "Copa del Pacífico",
          platform: "playstation",
          gameEdition: "FC 26",
        },
      })),
    });
    renderApp("/player/invitations");
    expect(await screen.findByRole("button", { name: "Copa del Pacífico" })).toBeInTheDocument();
    expect(await screen.findAllByRole("button", { name: /Revisar invitación de/ })).toHaveLength(2);
    expect(screen.queryByText("Copa anterior")).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Historial" }));
    expect(await screen.findByText("Copa anterior")).toBeInTheDocument();
    expect(screen.queryByText("Copa del Pacífico")).toBeNull();
  });

  it("files an expired competition invite under history instead of offering it", async () => {
    const api = playerApi();
    const user = userEvent.setup();
    api.routes["/players/me/entry-invitations"] = json({
      invitations: [
        {
          id: "invite-expired",
          status: "pending",
          message: null,
          createdAt: "2026-10-01T00:00:00Z",
          expiresAt: "2026-10-15T00:00:00Z",
          competition: {
            id: "cup-1",
            organizationId: "org-1",
            name: "Copa vencida",
            platform: "playstation",
            gameEdition: "FC 26",
          },
        },
      ],
    });
    renderApp("/player/invitations");
    expect(await screen.findAllByRole("button", { name: /Revisar invitación de/ })).toHaveLength(2);
    expect(screen.queryByText("Copa vencida")).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Historial" }));
    expect(await screen.findByText("Copa vencida")).toBeInTheDocument();
    expect(screen.getByText("Vencida")).toBeInTheDocument();
  });

  it("keeps roster invitations available when the competition inbox fails", async () => {
    const api = playerApi();
    api.routes["/players/me/entry-invitations"] = () => apiError(403);
    renderApp("/player/invitations");
    expect(
      await screen.findByText("No se pudieron cargar las invitaciones de competición"),
    ).toBeInTheDocument();
    expect(await screen.findAllByRole("button", { name: /Revisar invitación de/ })).toHaveLength(2);
  });
});

describe("player home on /player", () => {
  it("takes an authenticated player from the entry gate to /player and shows the dated fixture", async () => {
    playerApi();
    const user = userEvent.setup();
    renderApp("/");

    const fixture = await screen.findByRole("heading", { name: "Tu próximo enfrentamiento" });
    const hero = within(fixture.parentElement!);
    expect(hero.getByText("Cuervos FC1")).toBeInTheDocument();
    expect(hero.getByText("Tigres FC")).toBeInTheDocument();
    expect(hero.getByText(fixtureKickoff)).toBeInTheDocument();
    expect(hero.getByText("Liga Futrob · Jornada 4")).toBeInTheDocument();
    expect(currentLocation()).toEqual({ pathname: "/player", params: { club: "club-cuervos" } });

    await user.click(hero.getByRole("button", { name: "Ver competición" }));
    expect(await screen.findByRole("heading", { name: "Liga Futrob" })).toBeInTheDocument();
    expect(currentLocation()?.pathname).toBe("/orgs/org-1/competitions/competition-liga");
  });

  it("opens the next Encounter's Match Center from the fixture", async () => {
    const api = playerApi();
    const pending = Promise.withResolvers<Response>();
    api.routes["/organizations/org-1/encounters/encounter-1/match-center"] = () => pending.promise;
    const user = userEvent.setup();
    renderApp("/player?club=club-cuervos");

    const fixture = await screen.findByRole("heading", { name: "Tu próximo enfrentamiento" });
    await user.click(
      within(fixture.parentElement!).getByRole("button", { name: "Ver enfrentamiento" }),
    );
    expect(currentLocation()?.pathname).toBe(
      "/orgs/org-1/competitions/competition-liga/encounters/encounter-1",
    );
    expect(await screen.findByText("Cuervos FC1 VS Tigres FC")).toBeTruthy();
    expect(screen.queryByText("Partidos EA candidatos")).toBeNull();
    expect(api.requests.filter(({ path }) => path.endsWith("/match-center"))).toHaveLength(1);
    pending.resolve(apiError(403));
    await screen.findByText("Enfrentamiento no disponible");
    expect(screen.queryByText("Cuervos FC1 VS Tigres FC")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(currentLocation()).toEqual({ pathname: "/player", params: { club: "club-cuervos" } });
  });

  it("shows the no-fixture state while keeping the last match and other healthy sections", async () => {
    const api = playerApi();
    api.routes["/players/me/next-encounter"] = json({ encounter: null });
    renderApp("/player?club=club-cuervos");

    expect(await screen.findByText("Sin enfrentamientos programados")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Tu próximo enfrentamiento" })).toBeNull();
    expectLastMatch("6 – 0");
    expect(section("Invitaciones").getByText("2 invitaciones por responder")).toBeInTheDocument();
  });

  it("keeps healthy sections through a failed source and recovers it on retry", async () => {
    const api = playerApi();
    api.routes["/players/me/roster-invitations"] = () => apiError(403);
    const user = userEvent.setup();
    renderApp("/player?club=club-cuervos");

    await screen.findByRole("heading", { name: "Invitaciones" });
    expect(section("Invitaciones").getByText("No se pudo cargar")).toBeInTheDocument();
    expect(section("Tu próximo enfrentamiento").getByText("Tigres FC")).toBeInTheDocument();
    expectLastMatch("6 – 0");

    const recovered = Promise.withResolvers<Response>();
    api.routes["/players/me/roster-invitations"] = () => recovered.promise;
    await user.click(screen.getByRole("button", { name: "Reintentar Invitaciones" }));

    expect(await screen.findByText("Actualizando…")).toBeInTheDocument();
    expect(section("Tu próximo enfrentamiento").getByText("Tigres FC")).toBeInTheDocument();

    recovered.resolve(Response.json({ invitations: [invitation("invite-1", "pending")] }));
    expect(await screen.findByText("1 invitación por responder")).toBeInTheDocument();
    expect(screen.queryByText("No se pudo cargar")).toBeNull();
    expectLastMatch("6 – 0");
  });

  it("keeps pending invitations and the last match when switching ES and EN", async () => {
    playerApi();
    const user = userEvent.setup();
    renderApp("/player?club=club-cuervos");

    await screen.findByRole("heading", { name: "Invitaciones" });
    expect(section("Invitaciones").getByText("2 invitaciones por responder")).toBeInTheDocument();
    expectLastMatch("6 – 0");
    expect(screen.getByText(fixtureKickoff)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Perfil" }));
    await user.click(await screen.findByRole("button", { name: "English" }));
    await user.click(screen.getByRole("tab", { name: "Home" }));

    expect(await screen.findByRole("heading", { name: "Invitations" })).toBeInTheDocument();
    expect(section("Invitations").getByText("2 invitations to answer")).toBeInTheDocument();
    expectLastMatch("6 – 0", "Last match");
    expect(screen.getByText(fixtureKickoffEn)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View competition" })).toBeInTheDocument();
    expect(screen.getByText("Your activity with Cuervos FC1")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Profile" }));
    await user.click(await screen.findByRole("button", { name: "Español" }));
    await user.click(screen.getByRole("tab", { name: "Inicio" }));

    expect(await screen.findByRole("heading", { name: "Invitaciones" })).toBeInTheDocument();
    expect(section("Invitaciones").getByText("2 invitaciones por responder")).toBeInTheDocument();
    expectLastMatch("6 – 0");
  });

  it("starts with the first associated club and never labels club B data as club A", async () => {
    const api = playerApi();
    const user = userEvent.setup();
    renderApp("/player");

    expect(await screen.findByText("Tu actividad con Cuervos FC1")).toBeInTheDocument();
    expect(currentLocation()?.params).toEqual({ club: "club-cuervos" });
    expectLastMatch("6 – 0");
    expect(screen.queryByRole("heading", { name: "¿Dónde juegas?" })).toBeNull();

    const maderas = Promise.withResolvers<Response>();
    const served = api.routes["/players/me/recent-matches"]!;
    api.routes["/players/me/recent-matches"] = (url) =>
      url.searchParams.get("externalClubId") === "club-maderas" ? maderas.promise : served(url);
    await user.click(screen.getByRole("button", { name: "MADERAS FC" }));

    expect(screen.queryByText("Tu actividad con Cuervos FC1")).toBeNull();
    expect(screen.queryByText("6 – 0")).toBeNull();

    maderas.resolve(Response.json({ status: "ready", matches: [maderasMatch] }));
    expect(await screen.findByText("Tu actividad con MADERAS FC")).toBeInTheDocument();
    expectLastMatch("2 – 1");
    expect(screen.queryByText("6 – 0")).toBeNull();
  });

  it("loads the home snapshot once when entering without a club", async () => {
    const api = playerApi();
    renderApp("/player", { queryClient: createMobileQueryClient() });

    expect(await screen.findByText("Tu actividad con Cuervos FC1")).toBeInTheDocument();
    const reads = (path: string) => api.requests.filter((request) => request.path === path);
    expect(reads("/me/bootstrap")).toHaveLength(1);
    expect(reads("/players/me")).toHaveLength(0);
    expect(reads("/players/me/recent-matches")).toHaveLength(1);
    expect(reads("/players/me/game-profile")).toHaveLength(1);
    expect(reads("/players/me/next-encounter")).toHaveLength(1);
    expect(reads("/players/me/roster-invitations")).toHaveLength(1);
    expect(reads("/organizations/mine")).toHaveLength(0);
    expect(reads("/authorization/effective-access")).toHaveLength(0);
  });

  it("opens the home when the organizations list is unavailable", async () => {
    const api = playerApi();
    api.routes["/organizations/mine"] = () => apiError(503);
    renderApp("/player");

    expect(await screen.findByText("Tu actividad con Cuervos FC1")).toBeInTheDocument();
    expect(screen.queryByText("No pudimos cargar este espacio")).toBeNull();
  });

  it("keeps healthy sections when the profile fails on entry without a club", async () => {
    const api = playerApi();
    api.routes["/players/me"] = () => apiError(503);
    renderApp("/player");

    expect(await screen.findByText("2 invitaciones por responder")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Liga Futrob, Liga · En curso · Resultados: Automático (EA Clubs)",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("No pudimos cargar tu inicio")).toBeNull();
  });

  it("keeps an explicit club that is not associated instead of falling back to the first", async () => {
    playerApi();
    renderApp("/player?club=club-unknown");

    expect(
      await screen.findByRole("heading", { name: "Ese club no está asociado a tu perfil" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Tu actividad con/)).toBeNull();
    expect(screen.queryByText("6 – 0")).toBeNull();
  });

  it("shows the manual schedule without asking a manual-only player to find an EA club", async () => {
    const api = playerApi();
    api.routes["/players/me"] = json({ ...profile, externalClubs: [], gameAccounts: [] });
    api.routes["/competitions/mine"] = json({
      competitions: competitions.competitions.map(({ competition, role }) => ({
        role,
        competition: { ...competition, resultSource: "manual" },
      })),
    });
    renderApp("/player");

    expect(await screen.findByText(fixtureKickoff)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buscar mi club" })).toBeNull();
  });

  it("asks for a club when the profile has none associated", async () => {
    const api = playerApi();
    api.routes["/players/me"] = json({ ...profile, externalClubs: [] });
    renderApp("/player");

    expect(await screen.findByRole("heading", { name: "¿Dónde juegas?" })).toBeInTheDocument();
    expect(screen.queryByText(/^Tu actividad con/)).toBeNull();
    expect(currentLocation()?.params).toEqual({});
  });

  it.each(["/player?club=club-cuervos", "/player"])(
    "clears the session and shows login when the home answers 401 (%s)",
    async (href) => {
      const api = playerApi();
      api.routes["/players/me"] = () => apiError(401);
      renderApp(href);

      expect(await screen.findByRole("button", { name: "Iniciar sesión" })).toBeInTheDocument();
      expect(screen.queryByText("Tu actividad con Cuervos FC1")).toBeNull();
      expect(await getSession()).toBeNull();
    },
  );

  it("lets a neighboring 200 sign-in return to the dated home after a 401", async () => {
    const api = playerApi();
    api.routes["/players/me"] = () => apiError(401);
    api.routes["/api/auth/sign-in/email"] = json({
      token: "session-after-reentry",
      user: { id: "actor-1", name: "Davos", email: "davos@example.com" },
    });
    const user = userEvent.setup();
    renderApp("/player?club=club-cuervos");

    expect(await screen.findByRole("button", { name: "Iniciar sesión" })).toBeInTheDocument();
    expect(await getSession()).toBeNull();

    api.routes["/players/me"] = json(profile);
    await user.type(screen.getByLabelText("Correo electrónico"), "davos@example.com");
    await user.type(screen.getByLabelText("Contraseña"), "password1");
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(await screen.findByText("Tu actividad con Cuervos FC1")).toBeInTheDocument();
    const fixture = screen.getByRole("heading", { name: "Tu próximo enfrentamiento" });
    const hero = within(fixture.parentElement!);
    expect(hero.getByText("Cuervos FC1")).toBeInTheDocument();
    expect(hero.getByText("Tigres FC")).toBeInTheDocument();
    expect(hero.getByText(fixtureKickoff)).toBeInTheDocument();
    expect(await getSession()).toMatchObject({ token: "session-after-reentry" });
    expect(currentLocation()).toEqual({ pathname: "/player", params: { club: "club-cuervos" } });
  });

  it("opens an implemented competition screen from the home", async () => {
    playerApi();
    const user = userEvent.setup();
    renderApp("/player?club=club-cuervos");

    await user.click(
      await screen.findByRole("button", {
        name: "Liga Futrob, Liga · En curso · Resultados: Automático (EA Clubs)",
      }),
    );

    expect(
      await screen.findByText("Liga · En curso · Resultados: Automático (EA Clubs)"),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Liga Futrob" })).toBeInTheDocument();
    expect(currentLocation()?.pathname).toBe("/orgs/org-1/competitions/competition-liga");
  });

  it("cancels pending home reads on unmount so a late 401 changes nothing", async () => {
    const api = playerApi();
    const late = Promise.withResolvers<Response>();
    const held = ["/players/me/next-encounter", "/players/me/roster-invitations"];
    for (const path of held) api.routes[path] = () => late.promise;
    renderApp("/player?club=club-cuervos");

    await waitFor(() =>
      expect(api.requests.map((request) => request.path)).toContain("/players/me/next-encounter"),
    );
    cleanupApp();
    await act(async () => late.resolve(apiError(401)));

    const pending = api.requests.filter((request) => held.includes(request.path));
    expect(new Set(pending.map((request) => request.path))).toEqual(new Set(held));
    expect(pending.every((request) => request.signal?.aborted)).toBe(true);
    expect(await getSession()).toMatchObject({ token: "session-token" });
  });
});

describe("roster invitation responses", () => {
  it.each([
    ["Aceptar", "accept"],
    ["Rechazar", "decline"],
  ])("sends %s through the SDK", async (label, action) => {
    const api = playerApi();
    const respond = vi.fn((_url: URL, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toEqual({ action });
      return Response.json({
        status: action === "accept" ? "accepted" : "declined",
        membership: null,
      });
    });
    api.routes["/roster-invitations/invite-1/respond"] = respond;
    renderApp("/player?club=club-cuervos");
    const user = userEvent.setup();
    const invitations = await screen.findAllByRole("button", { name: /Revisar invitación de/ });
    await user.click(invitations[0]!);
    const dialog = screen.getByRole("dialog", { name: "Invitación de equipo" });
    expect(within(dialog).getByText(/Ana te invita a jugar/)).toBeInTheDocument();
    expect(respond).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: label }));
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
  });

  /** The player is in no competition until `join` runs. */
  function joiningApi() {
    const api = playerApi();
    let joined = false;
    const mine = () => Response.json(joined ? competitions : { competitions: [] });
    api.routes["/competitions/mine"] = mine;
    api.routes["/roster-invitations/invite-1/respond"] = () => {
      joined = true;
      return Response.json({ status: "accepted", membership: null });
    };
    api.routes["/roster-invitations/accept"] = () => {
      joined = true;
      return Response.json({
        id: "membership",
        organizationId: "org-1",
        competitionId: "competition-liga",
        teamId: "team-cuervos",
        playerProfileId: "player",
        gameAccountId: null,
        role: "player",
        createdAt: "2026-01-01T00:00:00.000Z",
      });
    };
    return { api, mine, hasJoined: () => joined };
  }

  async function acceptFirstInvitation(user: ReturnType<typeof userEvent.setup>) {
    const invitations = await screen.findAllByRole("button", { name: /Revisar invitación de/ });
    await user.click(invitations[0]!);
    await user.click(screen.getByRole("button", { name: "Aceptar" }));
  }

  async function expectJoinedCompetition(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("tab", { name: "Torneos" }));
    expect(await screen.findByRole("button", { name: /^Liga Futrob/ })).toBeInTheDocument();
  }

  it("shows the joined team's competition in Mis competiciones after accepting", async () => {
    const { hasJoined } = joiningApi();
    renderApp("/player?club=club-cuervos", { queryClient: createMobileQueryClient() });
    const user = userEvent.setup();
    await acceptFirstInvitation(user);
    await waitFor(() => expect(hasJoined()).toBe(true));
    await expectJoinedCompetition(user);
  });

  it("shows it when a read asked before accepting answers afterwards", async () => {
    const { api, mine, hasJoined } = joiningApi();
    let answerBefore = () => {};
    const before = new Promise<Response>((resolve) => {
      answerBefore = () => resolve(Response.json({ competitions: [] }));
    });
    // The entry gate reads it first; the invitations' own read is the one that hangs.
    let gateRead = false;
    api.routes["/competitions/mine"] = () => {
      if (hasJoined() || !gateRead) {
        gateRead = true;
        return mine();
      }
      return before;
    };
    renderApp("/player/invitations", { queryClient: createMobileQueryClient() });
    const user = userEvent.setup();
    await acceptFirstInvitation(user);
    await waitFor(() => expect(hasJoined()).toBe(true));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await act(async () => answerBefore());

    act(() => useRouter().push("/player/competitions"));
    expect(await screen.findByRole("button", { name: /^Liga Futrob/ })).toBeInTheDocument();
  });

  it("shows it after joining through a link", async () => {
    const { hasJoined } = joiningApi();
    renderApp("/player/competitions", { queryClient: createMobileQueryClient() });
    const user = userEvent.setup();
    expect(
      await screen.findByText("Tu club aún no participa en competiciones"),
    ).toBeInTheDocument();
    act(() => useRouter().push("/roster-invitations/accept/roster-token"));
    await waitFor(() => expect(currentLocation()?.pathname).toBe("/player"));
    expect(hasJoined()).toBe(true);
    await screen.findByRole("tab", { name: "Torneos" });
    await expectJoinedCompetition(user);
  });
});
