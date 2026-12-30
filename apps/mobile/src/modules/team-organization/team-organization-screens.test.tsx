import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  ActivityEntryDto,
  CompetitionTeamManagementDetailResponse,
  GetMyTeamsResponse,
  MembershipSummaryDto,
  OrganizationMemberDto,
  PlayerTeamMembershipDto,
} from "@futrob/api-contracts";
import * as SecureStore from "expo-secure-store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MOBILE_PERMISSION } from "@/modules/authorization/permissions";
import {
  createMobileQueryClient,
  createTestMobileQueryClient,
} from "@/modules/query/create-query-client";
import { clearSession, getSession, saveSession } from "@/modules/identity/session-store";
import { profile, snapshot } from "@/modules/player-home/player-home.fixtures";
import { mockAppState } from "../../../test/app-state";
import { currentLocation } from "../../../test/expo-router";
import { apiError, installFakeApi, type FakeRoute } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";

const date = "2026-09-01T00:00:00.000Z";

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

function team(
  id: string,
  name: string,
  competitionId: string,
  active = false,
): PlayerTeamMembershipDto {
  return {
    membership: {
      id,
      organizationId: "org-1",
      competitionId,
      teamId: `team-${id}`,
      playerProfileId: "profile-1",
      gameAccountId: null,
      role: "captain",
      createdAt: date,
    },
    team: { id: `team-${id}`, organizationId: "org-1", name, createdAt: date },
    active,
  };
}

const myTeams: GetMyTeamsResponse = {
  teams: [
    team("rm-tigres", "Tigres FC", "competition-copa"),
    team("rm-cuervos", "Cuervos FC", "competition-liga", true),
  ],
  activeRosterMembershipId: "rm-cuervos",
};

const teamDetail: CompetitionTeamManagementDetailResponse = {
  team: { id: "team-rm-cuervos", organizationId: "org-1", name: "Cuervos FC", createdAt: date },
  entry: {
    id: "entry-1",
    organizationId: "org-1",
    competitionId: "competition-liga",
    teamId: "team-rm-cuervos",
    status: "approved",
    createdAt: date,
  },
  roster: { state: "open", memberCount: 2, maxSize: 8, lockedAt: null },
  externalClub: null,
  members: [
    {
      membership: { ...myTeams.teams[1]!.membership, id: "rm-cuervos" },
      presentation: {
        displayName: "Davos",
        avatarUrl: null,
        gameAccount: { platform: "playstation", gameEdition: "fc27" },
      },
    },
    {
      membership: { ...myTeams.teams[1]!.membership, id: "rm-lucia", role: "player" },
      presentation: { displayName: "Lucía", avatarUrl: null, gameAccount: null },
    },
  ],
};

const members: OrganizationMemberDto[] = [
  {
    actorId: "actor-1",
    displayName: "Ana",
    email: "ana@example.com",
    role: "organizer",
    joinedAt: date,
    access: { kind: "inherited" },
  },
  {
    actorId: "actor-2",
    displayName: "Bruno",
    email: null,
    role: "staff",
    joinedAt: date,
    access: { kind: "inherited" },
  },
];

function activity(id: string, overrides: Partial<ActivityEntryDto> = {}): ActivityEntryDto {
  return {
    id,
    organizationId: "org-1",
    competitionId: "competition-liga",
    audience: "team",
    kind: "selection_confirmation",
    status: "open",
    requiresAction: true,
    resourceType: "encounter",
    resourceId: "encounter-1",
    subject: {
      competitionName: "Liga Futrob",
      encounterLabel: "Cuervos FC vs Tigres FC",
      teamName: "Cuervos FC",
      outcome: null,
    },
    openedAt: date,
    closedAt: null,
    expiresAt: null,
    lastEventAt: date,
    ...overrides,
  };
}

const json = (data: unknown) => () => Response.json(data);

function access(allowed: readonly string[]) {
  return {
    actorId: "actor-1",
    scope: { organizationId: "org-1" },
    roles: [],
    permissions: allowed.map((permission) => ({
      permission,
      allowed: true,
      decidedAt: "organization",
    })),
  };
}

function problem(status: number, code: string) {
  return Response.json(
    { code, messageKey: code, requestId: "8ef98de4-a8ab-4e88-a864-b36857421667" },
    { status },
  );
}

/** A signed-in organizer; `org` and `team` are the permissions each scope grants. */
function api(
  { org = [] as readonly string[], team: teamPermissions = [] as readonly string[] } = {},
  routes: Record<string, FakeRoute> = {},
) {
  return installFakeApi({
    "/identity/onboarding": json({
      completed: true,
      completedAt: date,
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
    "/players/me/teams": json(myTeams),
    "/authorization/effective-access": (url) =>
      Response.json(access(url.searchParams.get("teamId") ? teamPermissions : org)),
    ...routes,
  });
}

function bodyOf(init: RequestInit | undefined): unknown {
  return JSON.parse(String(init?.body));
}

beforeEach(async () => {
  await saveSession({
    token: "session-token",
    user: { id: "actor-1", name: "Ana", email: "ana@example.com" },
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

describe("«Más» destinations", () => {
  it("opens Activity from a single accessible button in the player profile", async () => {
    api();
    const user = userEvent.setup();
    renderApp("/player/more");
    await screen.findByRole("button", { name: "Mis equipos" });
    await user.click(screen.getByRole("button", { name: "Actividad" }));
    expect(currentLocation()?.pathname).toBe("/player/activity");
  });

  it("offers My teams in the personal space", async () => {
    api();
    const user = userEvent.setup();
    renderApp("/player/more");

    await user.click(await screen.findByRole("button", { name: "Mis equipos" }));
    expect(currentLocation()?.pathname).toBe("/player/teams");
  });

  it("shows organization members and settings only with their permissions", async () => {
    api({ org: [MOBILE_PERMISSION.organizationsMembershipsRead] });
    renderApp("/orgs/org-1/more");

    expect(await screen.findByRole("button", { name: "Miembros" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Actividad" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ajustes" })).toBeNull();
  });

  it("leads from a competition to the actor's Team", async () => {
    api();
    const user = userEvent.setup();
    renderApp("/orgs/org-1/competitions/competition-liga/more");

    await user.click(await screen.findByRole("button", { name: "Mi equipo" }));
    expect(currentLocation()?.pathname).toBe("/orgs/org-1/competitions/competition-liga/team");
  });
});

describe("My teams", () => {
  it("lists the active Team first and makes another Team active", async () => {
    let active = "rm-cuervos";
    const fake = api(
      {},
      {
        "/players/me/teams": () =>
          Response.json({
            activeRosterMembershipId: active,
            teams: myTeams.teams.map((item) => ({
              ...item,
              active: item.membership.id === active,
            })),
          }),
        "/players/me/active-team": (_url, init) => {
          active = (bodyOf(init) as { rosterMembershipId: string }).rosterMembershipId;
          return Response.json({ actorId: "actor-1", rosterMembershipId: active, updatedAt: date });
        },
      },
    );
    const user = userEvent.setup();
    renderApp("/player/teams");

    const list = within(await screen.findByLabelText("Mis equipos", { selector: "[role=list]" }));
    const rows = await list.findAllByRole("button");
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(["Cuervos FC", "Tigres FC"]);
    expect(rows[0]).toHaveAttribute("aria-selected", "true");

    await user.click(rows[1]!);
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Usar como equipo activo" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fake.requests.some((request) => request.path === "/players/me/active-team")).toBe(true);
    expect(await screen.findByRole("button", { name: "Tigres FC" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("opens a Team's roster from its actions", async () => {
    api();
    const user = userEvent.setup();
    renderApp("/player/teams");

    await user.click(await screen.findByRole("button", { name: "Tigres FC" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Ver plantilla" }),
    );
    expect(currentLocation()?.pathname).toBe("/orgs/org-1/competitions/competition-copa/team");
  });

  it("keeps a newer session when an older session's change answers 401", async () => {
    let answer: (response: Response) => void = () => undefined;
    api(
      {},
      {
        "/players/me/active-team": () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      },
    );
    const user = userEvent.setup();
    const queryClient = createTestMobileQueryClient();
    renderApp("/player/teams", { queryClient });

    await user.click(await screen.findByRole("button", { name: "Tigres FC" }));
    const makeActive = within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Usar como equipo activo",
    });
    await user.click(makeActive);
    await waitFor(() => expect(makeActive).toHaveAttribute("aria-disabled", "true"));
    await saveSession({
      token: "newer-session-token",
      user: { id: "actor-2", name: "Bea", email: "bea@example.com" },
    });
    answer(apiError(401));

    // The change has settled, 401 handling included, once its mutation is no longer pending.
    await waitFor(() =>
      expect(
        queryClient
          .getMutationCache()
          .getAll()
          .map((m) => m.state.status),
      ).toEqual(["error"]),
    );
    expect(await getSession()).toMatchObject({ token: "newer-session-token" });
  });

  it("says so when the actor has no Team yet", async () => {
    api({}, { "/players/me/teams": json({ teams: [], activeRosterMembershipId: null }) });
    renderApp("/player/teams");

    expect(await screen.findByText("Todavía no estás en ningún equipo")).toBeInTheDocument();
  });
});

describe("Team roster", () => {
  const detailPath =
    "/organizations/org-1/competitions/competition-liga/team-management/team-rm-cuervos";
  const rosterPath = "/organizations/org-1/competitions/competition-liga/teams/team-rm-cuervos";
  const captain = [
    MOBILE_PERMISSION.teamsRosterRead,
    MOBILE_PERMISSION.teamsRosterManage,
    MOBILE_PERMISSION.teamsRosterRolesManage,
    MOBILE_PERMISSION.teamsInvitationsManage,
  ];

  it("keeps the player roster read-only even when the user also captains the team", async () => {
    api({ team: captain }, { [detailPath]: json(teamDetail) });
    renderApp("/orgs/org-1/competitions/competition-liga/team?view=player");
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Ver toda la plantilla" }));
    expect(await screen.findByText("Plantilla · 2 de 8")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invitar jugador" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Lucía/ })).toBeNull();
  });

  it("shows the roster and lets the captain change a role", async () => {
    let lucia = "player";
    api(
      { team: captain },
      {
        [detailPath]: () =>
          Response.json({
            ...teamDetail,
            members: teamDetail.members.map((member) =>
              member.membership.id === "rm-lucia"
                ? { ...member, membership: { ...member.membership, role: lucia } }
                : member,
            ),
          }),
        [`${rosterPath}/roster/rm-lucia`]: (_url, init) => {
          lucia = (bodyOf(init) as { role: string }).role;
          return Response.json({ ...teamDetail.members[1]!.membership, role: lucia });
        },
      },
    );
    const user = userEvent.setup();
    renderApp("/orgs/org-1/competitions/competition-liga/team");

    expect(await screen.findByRole("heading", { name: "Cuervos FC" })).toBeInTheDocument();
    expect(await screen.findByText("Plantilla · 2 de 8")).toBeInTheDocument();
    expect(screen.getByText("Capitán")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Lucía" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Subcapitán" }));

    expect(await screen.findByText("Subcapitán · Sin cuenta de juego")).toBeInTheDocument();
  });

  it("creates a roster invitation link with the chosen role", async () => {
    let requested: unknown;
    api(
      { team: captain },
      {
        [detailPath]: json(teamDetail),
        [`${rosterPath}/roster-invitations`]: (_url, init) => {
          requested = bodyOf(init);
          return Response.json({
            invitationId: "invitation-1",
            organizationId: "org-1",
            competitionId: "competition-liga",
            teamId: "team-rm-cuervos",
            role: "vice_captain",
            status: "pending",
            expiresAt: "2026-09-08T00:00:00.000Z",
            createdAt: date,
            token: "roster-token",
          });
        },
      },
    );
    const user = userEvent.setup();
    renderApp("/orgs/org-1/competitions/competition-liga/team");

    await user.click(await screen.findByRole("button", { name: "Invitar jugador" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Subcapitán" }));
    await user.click(dialog.getByRole("button", { name: "Crear enlace" }));

    expect(
      await dialog.findByDisplayValue(/\/roster-invitations\/accept\/roster-token$/),
    ).toBeInTheDocument();
    expect(requested).toMatchObject({ role: "vice_captain" });
    expect(dialog.getByRole("button", { name: "Compartir enlace" })).toBeInTheDocument();
  });

  it("explains why a full roster cannot invite", async () => {
    api(
      { team: captain },
      {
        [detailPath]: json({
          ...teamDetail,
          roster: { ...teamDetail.roster, memberCount: 8 },
        }),
      },
    );
    renderApp("/orgs/org-1/competitions/competition-liga/team");

    expect(await screen.findByText("La plantilla está completa.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Invitar jugador" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("shows a player without roster access a permission state, and no actions", async () => {
    const fake = api({ team: [] });
    renderApp("/orgs/org-1/competitions/competition-liga/team");

    expect(await screen.findByText("No puedes ver esta plantilla")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invitar jugador" })).toBeNull();
    expect(fake.requests.some((request) => request.path === detailPath)).toBe(false);
  });

  it("says so when the actor plays no Team in the competition", async () => {
    api({ team: captain });
    renderApp("/orgs/org-1/competitions/competition-otra/team");

    expect(await screen.findByText("No juegas en esta competición")).toBeInTheDocument();
  });
});

describe("Organization members", () => {
  const manager = [
    MOBILE_PERMISSION.organizationsMembershipsRead,
    MOBILE_PERMISSION.organizationsInvitationsManage,
    MOBILE_PERMISSION.organizationsRolesManage,
  ];

  it("lists members and explains why the last organizer keeps the role", async () => {
    api(
      { org: manager },
      {
        "/organizations/org-1/members": json({ members }),
        "/organizations/org-1/members/actor-1/role": () =>
          problem(409, "authorization.last_organizer"),
      },
    );
    const user = userEvent.setup();
    renderApp("/orgs/org-1/members");

    await user.click(await screen.findByRole("button", { name: "Ana" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Staff" }));

    expect(
      await dialog.findByText("La organización necesita al menos un organizador."),
    ).toBeInTheDocument();
  });

  it("creates an invitation link for the chosen organization role", async () => {
    let requested: unknown;
    api(
      { org: manager },
      {
        "/organizations/org-1/members": json({ members }),
        "/organizations/org-1/invitations": (_url, init) => {
          requested = bodyOf(init);
          return Response.json({
            invitationId: "invitation-1",
            token: "org-token",
            expiresAt: "2026-09-08T00:00:00.000Z",
            redeemPolicy: "single",
            maxRedemptions: null,
          });
        },
      },
    );
    const user = userEvent.setup();
    renderApp("/orgs/org-1/members");

    await user.click(await screen.findByRole("button", { name: "Invitar miembro" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Staff" }));
    await user.click(dialog.getByRole("button", { name: "Crear enlace" }));

    expect(
      await dialog.findByDisplayValue(/\/invitations\/accept\/org-token$/),
    ).toBeInTheDocument();
    expect(requested).toEqual({ role: "staff" });
  });

  it("shows a read-only list without role or invitation actions", async () => {
    api(
      { org: [MOBILE_PERMISSION.organizationsMembershipsRead] },
      { "/organizations/org-1/members": json({ members }) },
    );
    renderApp("/orgs/org-1/members");

    expect(await screen.findByText("Ana")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ana" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Invitar miembro" })).toBeNull();
  });

  it("shows a permission state without memberships access", async () => {
    api({ org: [] });
    renderApp("/orgs/org-1/members");

    expect(await screen.findByText("No puedes ver los miembros")).toBeInTheDocument();
  });
});

describe("Organization settings", () => {
  const profilePath = "/organizations/org-1";
  const stored = {
    organizationId: "org-1",
    name: "Liga Norte",
    slug: "liga-norte",
    timeZone: "America/Lima",
    logo: { kind: "monogram" },
  };

  it("saves only the changed fields", async () => {
    let requested: unknown;
    api(
      { org: [MOBILE_PERMISSION.organizationsUpdate] },
      {
        [profilePath]: (_url, init) => {
          if (init?.method === "PATCH") {
            requested = bodyOf(init);
            return Response.json({ ...stored, name: "Liga Sur" });
          }
          return Response.json(stored);
        },
      },
    );
    const user = userEvent.setup();
    renderApp("/orgs/org-1/settings");

    const name = await screen.findByLabelText("Nombre");
    await user.clear(name);
    await user.type(name, "Liga Sur");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Cambios guardados.")).toBeInTheDocument();
    expect(requested).toEqual({ name: "Liga Sur" });
  });

  it.each([
    {
      reread: "brings another editor's address",
      answer: () => Response.json({ ...stored, slug: "liga-remota" }),
      address: "liga-remota",
    },
    {
      reread: "fails",
      answer: () => problem(503, "service_unavailable"),
      address: "liga-norte",
    },
  ])("keeps only the edited name when the read on return $reread", async ({ answer, address }) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T18:00:00.000Z") });
    const appStateChanged = mockAppState();
    const client = createMobileQueryClient();
    let reads = 0;
    let requested: unknown;
    api(
      { org: [MOBILE_PERMISSION.organizationsUpdate] },
      {
        [profilePath]: (_url, init) => {
          if (init?.method === "PATCH") {
            requested = bodyOf(init);
            return Response.json({ ...stored, name: "Liga Sur", slug: address });
          }
          reads += 1;
          return reads === 1 ? Response.json(stored) : answer();
        },
      },
    );
    const user = userEvent.setup();
    renderApp("/orgs/org-1/settings", { queryClient: client });
    const name = await screen.findByLabelText("Nombre");
    await user.clear(name);
    await user.type(name, "Liga Sur");

    act(() => appStateChanged("background"));
    vi.setSystemTime(new Date("2026-10-01T18:04:00.000Z"));
    act(() => appStateChanged("active"));
    await waitFor(() => {
      expect(reads).toBe(2);
      expect(client.isFetching()).toBe(0);
    });

    expect(screen.getByLabelText("Nombre")).toHaveValue("Liga Sur");
    expect(screen.getByLabelText("Dirección")).toHaveValue(address);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText("Cambios guardados.")).toBeInTheDocument();
    expect(requested).toEqual({ name: "Liga Sur" });
    client.clear();
  });

  it("keeps the saved profile when a read started before the save answers late", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T18:00:00.000Z") });
    const appStateChanged = mockAppState();
    const client = createMobileQueryClient();
    const lateRead = Promise.withResolvers<Response>();
    let reads = 0;
    api(
      { org: [MOBILE_PERMISSION.organizationsUpdate] },
      {
        [profilePath]: (_url, init) => {
          if (init?.method === "PATCH") return Response.json({ ...stored, name: "Liga Sur" });
          reads += 1;
          return reads === 1 ? Response.json(stored) : lateRead.promise;
        },
      },
    );
    const user = userEvent.setup();
    renderApp("/orgs/org-1/settings", { queryClient: client });
    const name = await screen.findByLabelText("Nombre");
    await user.clear(name);
    await user.type(name, "Liga Sur");

    act(() => appStateChanged("background"));
    vi.setSystemTime(new Date("2026-10-01T18:04:00.000Z"));
    act(() => appStateChanged("active"));
    await waitFor(() => expect(reads).toBe(2));
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText("Cambios guardados.")).toBeInTheDocument();
    lateRead.resolve(Response.json(stored));
    await waitFor(() => expect(client.isFetching()).toBe(0));

    expect(screen.getByLabelText("Nombre")).toHaveValue("Liga Sur");
    client.clear();
  });

  it("explains a taken address", async () => {
    api(
      { org: [MOBILE_PERMISSION.organizationsUpdate] },
      {
        [profilePath]: (_url, init) =>
          init?.method === "PATCH"
            ? problem(409, "organizations.slug_conflict")
            : Response.json(stored),
      },
    );
    const user = userEvent.setup();
    renderApp("/orgs/org-1/settings");

    const slug = await screen.findByLabelText("Dirección");
    await user.clear(slug);
    await user.type(slug, "liga-sur");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Esa dirección ya está en uso.")).toBeInTheDocument();
  });

  it("shows a permission state to who may not update the organization", async () => {
    api({ org: [MOBILE_PERMISSION.organizationsRead] });
    renderApp("/orgs/org-1/settings");

    expect(await screen.findByText("No puedes cambiar los ajustes")).toBeInTheDocument();
  });
});

describe("Activity", () => {
  it("pages through the organization feed", async () => {
    api(
      {},
      {
        "/organizations/org-1/activities": (url) =>
          Response.json(
            url.searchParams.get("cursor") === "page-2"
              ? {
                  activities: [
                    activity("a-2", { kind: "competition_published", resourceType: "competition" }),
                  ],
                  nextCursor: null,
                }
              : { activities: [activity("a-1")], nextCursor: "page-2" },
          ),
      },
    );
    const user = userEvent.setup();
    renderApp("/orgs/org-1/activity");

    expect(await screen.findByText("Confirmar selección")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cargar más" }));
    expect(await screen.findByText("Competición publicada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cargar más" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Competición publicada" }));
    expect(currentLocation()?.pathname).toBe("/orgs/org-1/competitions/competition-liga");
  });

  it.each([
    ["selection_confirmation", "Confirmar selección"],
    ["schedule_change", "Responder reprogramación"],
    ["ea_candidates", "Partidos de EA listos para elegir"],
    ["match_dispute", "Resolver disputa"],
  ] as const)(
    "opens the scoped match from %s and returns to Activity after a refusal",
    async (kind, title) => {
      const user = userEvent.setup();
      const staff = kind === "match_dispute";
      const path = staff ? "/orgs/org-1/activity" : "/player/activity";
      api(
        {},
        {
          [staff ? "/organizations/org-1/activities" : "/players/me/activities"]: json({
            activities: [
              activity("one", {
                kind,
                audience: staff ? "organization" : "team",
                requiresAction: kind !== "ea_candidates",
                resourceId: "round:1",
              }),
            ],
            nextCursor: null,
          }),
          "/organizations/org-1/encounters/round%3A1/match-center": () =>
            Response.json({}, { status: 403 }),
        },
      );
      renderApp(path);
      const label = `${title} · Cuervos FC vs Tigres FC · Liga Futrob`;
      await user.click(await screen.findByRole("button", { name: label }));
      expect(currentLocation()?.pathname).toBe(
        "/orgs/org-1/competitions/competition-liga/encounters/round%3A1",
      );
      await screen.findByText("Enfrentamiento no disponible");
      await user.click(screen.getByRole("button", { name: "Volver" }));
      expect(currentLocation()?.pathname).toBe(path);
      expect(await screen.findByRole("button", { name: label })).toBeTruthy();
    },
  );

  it("links a row only to a screen that shows or answers it", async () => {
    api(
      {},
      {
        "/players/me/activities": json({
          activities: [
            activity("selection", { competitionId: null }),
            activity("dispute", { kind: "match_dispute", requiresAction: false, resourceId: "" }),
            activity("sent", {
              kind: "roster_invitation",
              requiresAction: false,
              resourceType: "roster_invitation",
            }),
          ],
          nextCursor: null,
        }),
      },
    );
    const user = userEvent.setup();
    renderApp("/player/activity");

    // Incomplete encounter references remain informational.
    expect(await screen.findByText("Confirmar selección")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar selección" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Resolver disputa" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Invitación enviada" }));
    expect(currentLocation()?.pathname).toBe("/orgs/org-1/competitions/competition-liga/team");
  });

  it("shows a permission state when the organization feed is for operators only", async () => {
    api({}, { "/organizations/org-1/activities": () => problem(403, "authorization.forbidden") });
    renderApp("/orgs/org-1/activity");

    expect(await screen.findByText("No puedes ver esta actividad")).toBeInTheDocument();
  });

  it("keeps approved results in All and lets the player enter a team code under Pending", async () => {
    api(
      {},
      {
        "/players/me/activities": json({
          activities: [
            activity("result", {
              kind: "official_result",
              status: "closed",
              requiresAction: false,
            }),
            activity("selection"),
          ],
          nextCursor: null,
        }),
      },
    );
    const user = userEvent.setup();
    renderApp("/player/activity");

    expect(await screen.findByText("Resultado aprobado")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Tengo un código de equipo" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Pendiente" }));
    expect(screen.queryByText("Resultado aprobado")).not.toBeInTheDocument();
    expect(screen.getByText("Confirmar selección")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tengo un código de equipo" })).toBeEnabled();
    await user.click(screen.getByRole("tab", { name: "Todo" }));
    expect(screen.getByText("Resultado aprobado")).toBeInTheDocument();
  });

  it("explains an empty personal feed", async () => {
    api({}, { "/players/me/activities": json({ activities: [], nextCursor: null }) });
    renderApp("/player/activity");

    expect(
      await screen.findByText(
        "Aquí verás tus invitaciones y la actividad de los equipos que representas.",
      ),
    ).toBeInTheDocument();
  });

  it("offers a retry when the feed fails", async () => {
    let fail = true;
    api(
      {},
      {
        "/players/me/activities": () =>
          fail
            ? problem(503, "api.unavailable")
            : Response.json({ activities: [activity("a-1")], nextCursor: null }),
      },
    );
    const user = userEvent.setup();
    renderApp("/player/activity");

    expect(await screen.findByText("No se pudo cargar la actividad")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Confirmar selección")).toBeInTheDocument();
  });
});
