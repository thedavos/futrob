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
import { playerExternalClubFixture, playerProfileFixture } from "./player-story-fixtures.ts";

const getMyTeams = vi.fn<() => Promise<GetMyTeamsResponse>>();
const getMyProfile = vi.fn<() => Promise<GetMyPlayerProfileResponse>>();

vi.mock("./teams-browser-client.ts", () => ({
  teamsBrowserClient: {
    getMyTeams: () => getMyTeams(),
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
        <PlayerCompetitionsPage />
      </QueryTestProvider>
    </I18nProvider>,
  );
}

describe("PlayerCompetitionsPage", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows a centered empty section when the player has no competitions", async () => {
    getMyTeams.mockResolvedValue({
      activeRosterMembershipId: null,
      teams: [],
    });
    getMyProfile.mockResolvedValue(playerProfileFixture());

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Tu club aún no participa en competiciones" }),
      ).toBeTruthy();
    });
    expect(screen.getByRole("heading", { name: "Mis competiciones" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Explorar competiciones" })).toHaveAttribute(
      "href",
      "/player/competitions/explore",
    );
    expect(screen.queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
    await waitFor(() => {
      expect(getMyProfile).toHaveBeenCalled();
    });
    expect(screen.queryByRole("link", { name: "Cambiar club" })).toBeNull();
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
        screen.getByRole("heading", { name: "Tu club aún no participa en competiciones" }),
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
    expect(screen.getByText("¿Buscas otro club?", { exact: false })).toBeTruthy();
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
    expect(
      screen.queryByRole("heading", { name: "Tu club aún no participa en competiciones" }),
    ).toBeNull();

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
    expect(screen.getByText("Equipo Alpha FC")).toBeTruthy();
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
    expect(
      screen.queryByRole("heading", { name: "Tu club aún no participa en competiciones" }),
    ).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Copa Invierno 2026")).toBeVisible();
    expect(screen.getByText("Competición sin nombre")).toBeVisible();
    expect(screen.getByText("Equipo Alpha FC")).toBeVisible();
    expect(screen.getByText("Equipo Beta FC")).toBeVisible();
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
    expect(screen.getByText("Team Alpha FC")).toBeVisible();
    expect(screen.queryByText("00000000-0000-4000-8000-000000000001", { exact: false })).toBeNull();
  });
});
