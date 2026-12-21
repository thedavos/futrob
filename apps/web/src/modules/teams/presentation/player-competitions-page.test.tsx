// @vitest-environment jsdom

import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { GetMyPlayerProfileResponse, GetMyTeamsResponse } from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { PlayerCompetitionsPage } from "./player-competitions-page.tsx";
import { accessibleCompetitionFixture } from "@/modules/player-home/presentation/player-home-page.fixtures.ts";
import {
  filterPlayerCompetitions,
  playerCompetitions,
  playerCompetitionsSearchSchema,
} from "./player-competitions-model.ts";
import {
  playerTeamMembershipFixture,
  playerExternalClubFixture,
  playerProfileFixture,
} from "./player-story-fixtures.ts";

vi.mock("@/modules/competitions/presentation/competitions-browser-client.ts", () => ({
  listMyAccessibleCompetitions: () => catalog(),
}));
const catalog = vi.fn(async () => ({ competitions: [] }));
const getMyTeams = vi.fn<() => Promise<GetMyTeamsResponse>>();
const getMyProfile = vi.fn<() => Promise<GetMyPlayerProfileResponse>>();

vi.mock("./teams-browser-client.ts", () => ({
  teamsBrowserClient: {
    getMyTeams: () => getMyTeams(),
    getMyNextEncounter: async () => ({ encounter: null }),
    getMyProfile: () => getMyProfile(),
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...props
  }: {
    to: string;
    params?: Record<string, string>;
    children?: ReactNode;
  }) => (
    <a href={to.replaceAll(/\$(\w+)/g, (_, key: string) => params?.[key] ?? "")} {...props}>
      {children}
    </a>
  ),
}));

function renderPage(locale: Locale = "es") {
  return render(
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <LiveStatusRegion />
      <QueryTestProvider>
        <PlayerCompetitionsPage search={{}} onSearchChange={vi.fn()} />
      </QueryTestProvider>
    </I18nProvider>,
  );
}

describe("PlayerCompetitionsPage", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows discovery and invitations when the player has no competitions", async () => {
    getMyTeams.mockResolvedValue({
      activeRosterMembershipId: null,
      teams: [],
    });
    getMyProfile.mockResolvedValue(playerProfileFixture());

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Encuentra tu primera competición" }),
      ).toBeTruthy();
    });
    expect(screen.getByRole("heading", { name: "Mis competiciones" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Explorar competiciones" })).toHaveAttribute(
      "href",
      "/player/competitions/explore",
    );
    expect(screen.queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
    expect(screen.getByRole("link", { name: /Invitaciones/ })).toHaveAttribute(
      "href",
      "/invitations",
    );
    await waitFor(() => {
      expect(getMyProfile).toHaveBeenCalled();
    });
    expect(screen.queryByRole("link", { name: "Cambiar club" })).toBeNull();
  });

  it("does not offer setup or load the list when roster access is denied", async () => {
    getMyTeams.mockRejectedValueOnce(futrobApiError(403, "authorization.forbidden"));
    renderPage();
    expect(await screen.findByText("No tienes acceso a esta página")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Explorar competiciones" })).toBeNull();
    expect(getMyProfile).not.toHaveBeenCalled();
  });
  it("keeps team access during a catalog failure and retries the failed read only", async () => {
    getMyTeams.mockResolvedValue({
      activeRosterMembershipId: null,
      teams: [playerTeamMembershipFixture()],
    });
    catalog.mockRejectedValueOnce(futrobApiError(500, "api.internal_error"));
    renderPage();
    const retry = await screen.findByRole("button", { name: "Reintentar" });
    expect(screen.getByText("Copa Invierno")).toBeVisible();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull());
    expect(getMyTeams).toHaveBeenCalledTimes(1);
    expect(catalog).toHaveBeenCalledTimes(2);
  });
  it("hides the switch-club line when the player has a single club", async () => {
    getMyTeams.mockResolvedValue({
      activeRosterMembershipId: null,
      teams: [],
    });
    getMyProfile.mockResolvedValue(
      playerProfileFixture({
        externalClubs: [playerExternalClubFixture()],
      }),
    );

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Encuentra tu primera competición" }),
      ).toBeTruthy();
    });
    await waitFor(() => {
      expect(getMyProfile).toHaveBeenCalled();
    });
    expect(screen.queryByRole("link", { name: "Cambiar club" })).toBeNull();
  });

  it("links Cambiar club to game data when the player has more than one club", async () => {
    getMyTeams.mockResolvedValue({
      activeRosterMembershipId: null,
      teams: [],
    });
    getMyProfile.mockResolvedValue(
      playerProfileFixture({
        externalClubs: [
          playerExternalClubFixture(),
          playerExternalClubFixture({
            externalClubId: "22110",
            externalClubName: "Fera Enjaulada",
          }),
        ],
      }),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Cambiar club" })).toHaveAttribute(
        "href",
        "/player/game-accounts",
      );
    });
    expect(screen.getByText("Elige otro club en Datos de juego.", { exact: false })).toBeTruthy();
  });

  it("reserves the competition list layout and announces loading once through the layout's live region", async () => {
    let resolveTeams: (value: GetMyTeamsResponse) => void = () => undefined;
    getMyTeams.mockReturnValue(
      new Promise((resolve) => {
        resolveTeams = resolve;
      }),
    );
    getMyProfile.mockReturnValue(new Promise(() => undefined));

    renderPage();

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveAttribute("aria-atomic", "true");
    expect(screen.getByRole("main").getAttribute("aria-busy")).toBeNull();
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Mis competiciones" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Explorar competiciones" })).toHaveAttribute(
      "href",
      "/player/competitions/explore",
    );
    expect(document.querySelectorAll("[data-slot='skeleton']")).toHaveLength(6);
    expect(screen.queryByRole("link", { name: /Competición/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Encuentra tu primera competición" })).toBeNull();

    await waitFor(() => {
      expect(status).toHaveTextContent("Cargando competiciones…");
    });
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(document.activeElement).toBe(document.body);

    resolveTeams({
      activeRosterMembershipId: "m1",
      teams: [
        {
          active: true,
          competitionName: "Liga Apertura 2026",
          team: {
            id: "t1",
            organizationId: "o1",
            name: "Alpha FC",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
          membership: {
            id: "m1",
            organizationId: "o1",
            competitionId: "c1",
            teamId: "t1",
            playerProfileId: "p1",
            gameAccountId: null,
            role: "player",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByText("Liga Apertura 2026")).toBeTruthy();
    });
    expect(status).toBeEmptyDOMElement();
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("lists competitions with resolved names and never renders the raw competition UUID", async () => {
    const rawUuid = "4c32e8a0-9a14-4d6e-91c0-0c7a5f3b8888";
    getMyTeams.mockResolvedValue({
      activeRosterMembershipId: "m1",
      teams: [
        {
          active: true,
          competitionName: "Liga Apertura 2026",
          team: {
            id: "t1",
            organizationId: "o1",
            name: "Alpha FC",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
          membership: {
            id: "m1",
            organizationId: "o1",
            competitionId: rawUuid,
            teamId: "t1",
            playerProfileId: "p1",
            gameAccountId: null,
            role: "player",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
        },
      ],
    });
    getMyProfile.mockResolvedValue(playerProfileFixture());

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Liga Apertura 2026")).toBeTruthy();
    });
    expect(screen.getByText("Alpha FC")).toBeTruthy();
    expect(screen.queryByText(rawUuid, { exact: false })).toBeNull();
    expect(screen.getByRole("link", { name: /^Liga Apertura 2026/ }).getAttribute("href")).toBe(
      `/orgs/o1/competitions/${rawUuid}/matches`,
    );
    expect(screen.getByRole("button", { name: "Explorar competiciones" })).toBeTruthy();
  });

  it("shows only RetryAlert on HTTP 500 and recovers into the named list (with localized fallback) on retry", async () => {
    const namedUuid = "5e90c312-2d1a-4b4e-8f55-1234567890ab";
    const missingUuid = "7a11d423-3e2b-4c5f-9a66-abcdef012345";
    getMyTeams.mockRejectedValueOnce(futrobApiError(500, "api.internal_error")).mockResolvedValue({
      activeRosterMembershipId: "m1",
      teams: [
        {
          active: true,
          competitionName: "Copa Invierno 2026",
          team: {
            id: "t1",
            organizationId: "o1",
            name: "Alpha FC",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
          membership: {
            id: "m1",
            organizationId: "o1",
            competitionId: namedUuid,
            teamId: "t1",
            playerProfileId: "p1",
            gameAccountId: null,
            role: "player",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
        },
        {
          active: false,
          competitionName: null,
          team: {
            id: "t2",
            organizationId: "o2",
            name: "Beta FC",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
          membership: {
            id: "m2",
            organizationId: "o2",
            competitionId: missingUuid,
            teamId: "t2",
            playerProfileId: "p1",
            gameAccountId: null,
            role: "captain",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
        },
      ],
    });
    getMyProfile.mockResolvedValue(playerProfileFixture());

    renderPage();

    expect(
      await screen.findByText(
        "No se pudieron cargar las competiciones. Comprueba la conexión e inténtalo de nuevo.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Encuentra tu primera competición" })).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Copa Invierno 2026")).toBeVisible();
    expect(screen.getByText("Competición sin nombre")).toBeVisible();
    expect(screen.getByText("Alpha FC")).toBeVisible();
    expect(screen.getByText("Beta FC")).toBeVisible();
    expect(screen.queryByText(namedUuid, { exact: false })).toBeNull();
    expect(screen.queryByText(missingUuid, { exact: false })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("localizes missing competition fallback and team label in English", async () => {
    getMyTeams.mockResolvedValue({
      activeRosterMembershipId: "m1",
      teams: [
        {
          active: true,
          competitionName: null,
          team: {
            id: "t1",
            organizationId: "o1",
            name: "Alpha FC",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
          membership: {
            id: "m1",
            organizationId: "o1",
            competitionId: "00000000-0000-4000-8000-000000000001",
            teamId: "t1",
            playerProfileId: "p1",
            gameAccountId: null,
            role: "player",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
        },
      ],
    });
    getMyProfile.mockResolvedValue(playerProfileFixture());

    renderPage("en");

    expect(await screen.findByText("Unnamed competition")).toBeVisible();
    expect(screen.getByText("Alpha FC")).toBeVisible();
    expect(screen.queryByText("00000000-0000-4000-8000-000000000001", { exact: false })).toBeNull();
  });
});

describe("Personal competition filters", () => {
  const memberships = ["Apertura", "Copa del Pacífico", "Copa de Invierno", "Liga juvenil"].map(
    (competitionName, i) =>
      playerTeamMembershipFixture({
        competitionName,
        team: {
          id: i < 2 ? "a" : "b",
          name: i < 2 ? "Águilas" : "Cuervos FC",
          organizationId: "org",
        },
        membership: { competitionId: String(i), id: "m" + i },
      }),
  );
  const catalogEntries = memberships.map((item, i) =>
    accessibleCompetitionFixture({
      name: item.competitionName ?? "",
      id: item.membership.competitionId,
      organizationId: "org",
      status: i === 3 ? "archived" : i === 1 ? "finished" : "published",
    }),
  );
  const rows = playerCompetitions(memberships, catalogEntries, "Sin nombre");

  it("uses memberships as the source of truth and never borrows another organization's metadata", () => {
    const list = playerCompetitions(
      [
        playerTeamMembershipFixture({
          competitionName: null,
          membership: { competitionId: "0" },
          team: { organizationId: "org" },
        }),
        ...memberships,
      ],
      [
        accessibleCompetitionFixture(),
        accessibleCompetitionFixture({ id: "0", name: "Another organization" }),
      ],
      "Sin nombre",
    );
    expect(list.map((row) => row.name)).toEqual([
      "Apertura",
      "Copa del Pacífico",
      "Copa de Invierno",
      "Liga juvenil",
    ]);
    expect(list[0]?.competition).toBeUndefined();
  });
  it("matches accents, case and team names and computes tab counts after filtering", () => {
    expect(filterPlayerCompetitions(rows, { q: "  PACIFICO " }).visible).toEqual([rows[1]]);
    const byTeam = filterPlayerCompetitions(rows, { q: "aguilas", tab: "active" });
    expect(byTeam.groups.all).toHaveLength(2);
    expect(byTeam.visible).toEqual([rows[0]]);
    expect(byTeam.groups.finished).toEqual([rows[1]]);
    expect(filterPlayerCompetitions(rows, { team: "b", tab: "finished" }).visible).toEqual([
      rows[3],
    ]);
    expect(filterPlayerCompetitions(rows, { team: "b", q: "aguilas" }).visible).toHaveLength(0);
  });
  it("ignores invalid URL parameters, stale teams and filters on a single card", () => {
    const search = playerCompetitionsSearchSchema.parse({ q: 123, tab: "random", team: "old" });
    expect(filterPlayerCompetitions(rows, search).visible).toEqual(rows);
    expect(
      filterPlayerCompetitions(rows.slice(0, 1), { q: "none", tab: "finished", team: "b" }).visible,
    ).toEqual([rows[0]]);
    expect(filterPlayerCompetitions(rows.slice(0, 3), {}).showSearch).toBe(false);
    expect(filterPlayerCompetitions(rows, {}).showSearch).toBe(true);
  });
});
