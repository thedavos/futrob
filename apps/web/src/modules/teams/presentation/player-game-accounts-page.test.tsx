// @vitest-environment jsdom

import type { ReactNode } from "react";
import { QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  GetMyPlayerProfileResponse,
  ListAccessibleCompetitionsResponse,
} from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { accessibleCompetitionFixture } from "@/modules/player-home/presentation/player-home-page.fixtures.ts";
import { PlayerGameAccountsPage } from "./player-game-accounts-page.tsx";

import { playerExternalClubFixture, playerProfileFixture } from "./player-story-fixtures.ts";

const oneClub = playerProfileFixture({
  externalClubs: [playerExternalClubFixture({ associatedAt: "2026-08-01T12:00:00.000Z" })],
});
const getMyProfile = vi.fn<() => Promise<GetMyPlayerProfileResponse>>();

vi.mock("./teams-browser-client.ts", () => ({
  teamsBrowserClient: {
    getMyProfile: () => getMyProfile(),
  },
}));

const listMyAccessibleCompetitions = vi.fn<() => Promise<ListAccessibleCompetitionsResponse>>(
  async () => ({ competitions: [] }),
);
vi.mock("@/modules/competitions/presentation/competitions-browser-client.ts", async (original) => ({
  ...(await original<object>()),
  listMyAccessibleCompetitions: () => listMyAccessibleCompetitions(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

describe("PlayerGameAccountsPage", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists associated clubs and dates even without an EA identifier", async () => {
    getMyProfile.mockResolvedValue(
      playerProfileFixture({
        externalClubs: [
          playerExternalClubFixture({ imageUrl: "https://example.com/crest.png" }),
          playerExternalClubFixture({
            externalClubId: "22110",
            externalClubName: "Fera",
            platform: "ps5",
          }),
        ],
      }),
    );
    renderPage();

    expect(await screen.findByRole("region", { name: "Night Owls" })).toHaveTextContent(
      "Club EA · ID 10754",
    );
    expect(screen.getByRole("button", { name: /Fera/ })).toHaveTextContent("Club EA · ID 22110");
    expect(screen.getAllByText(/Asociado el/)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Registrar identificador" })).toBeEnabled();
    expect(document.querySelector('[data-slot="club-crest-image"]')).toBeTruthy();
  });

  it("renders the new crest image when imageUrl changes after an earlier load error", async () => {
    const withCrest = (imageUrl: string) =>
      playerProfileFixture({ externalClubs: [playerExternalClubFixture({ imageUrl })] });
    getMyProfile
      .mockResolvedValueOnce(withCrest("https://example.com/broken-crest.png"))
      .mockResolvedValueOnce(withCrest("https://example.com/updated-crest.png"));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <QueryTestProvider client={queryClient}>
          <PlayerGameAccountsPage />
        </QueryTestProvider>
      </I18nProvider>,
    );

    const firstImg = await waitFor(() => {
      const el = document.querySelector<HTMLImageElement>('[data-slot="club-crest-image"]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(firstImg.getAttribute("src")).toBe("https://example.com/broken-crest.png");

    fireEvent.error(firstImg);
    expect(document.querySelector('[data-slot="club-crest-image"]')).toBeNull();
    expect(screen.getByText("NO")).toBeVisible();

    await queryClient.refetchQueries();

    const updatedImg = await waitFor(() => {
      const el = document.querySelector<HTMLImageElement>('[data-slot="club-crest-image"]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(updatedImg.getAttribute("src")).toBe("https://example.com/updated-crest.png");
  });

  it("asks for EA data only when an active competition reads it from EA", async () => {
    getMyProfile.mockResolvedValue(playerProfileFixture({ gameAccounts: [], externalClubs: [] }));
    listMyAccessibleCompetitions.mockResolvedValueOnce({
      competitions: [accessibleCompetitionFixture({ resultSource: "manual" })],
    });
    renderPage();

    expect(await screen.findByText("No necesitas una cuenta de EA")).toBeVisible();
    expect(screen.queryByText("Registra tu identificador de EA")).toBeNull();
    expect(screen.queryByRole("button", { name: "Añadir club" })).toBeNull();

    // Personal EA matches remain available to whoever wants them.
    fireEvent.click(screen.getByRole("button", { name: "Conectar EA de todos modos" }));
    expect(await screen.findByText("Registra tu identificador de EA")).toBeVisible();
  });

  it("localizes copy and dates in English without Spanish leakage", async () => {
    getMyProfile.mockResolvedValue(oneClub);
    renderPage("en");

    expect(await screen.findByRole("region", { name: "Night Owls" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Game data" })).toBeVisible();
    expect(screen.getByText(/Linked on .*Aug/)).toBeVisible();
    expect(screen.queryByText(/Asociado el/)).toBeNull();
    expect(screen.getByRole("button", { name: "Register identifier" })).toBeEnabled();
  });

  it("shows only RetryAlert on error and recovers when retrying", async () => {
    getMyProfile
      .mockRejectedValueOnce(futrobApiError(500, "api.internal_error"))
      .mockResolvedValue(oneClub);
    renderPage();

    expect(await screen.findByText("No se pudieron cargar tus datos de juego.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Añadir club" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("region", { name: "Night Owls" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it.each([401, 403])(
    "offers an exit instead of club actions when access is denied (%i)",
    async (status) => {
      getMyProfile.mockRejectedValueOnce(futrobApiError(status, "authorization.forbidden"));
      renderPage();
      expect(await screen.findByText("No tienes acceso a esta página")).toBeVisible();
      expect(screen.getByText("Volver al inicio").closest("a")).toHaveAttribute("href", "/player");
      expect(screen.queryByRole("button", { name: "Añadir club" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    },
  );

  it("shows empty state when no club is associated", async () => {
    getMyProfile.mockResolvedValue(playerProfileFixture());
    renderPage();

    expect(await screen.findByRole("button", { name: "Empezar registro" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Añadir club" })).toBeEnabled();
  });

  it("waits for the profile before offering registration", async () => {
    let resolveProfile!: (value: GetMyPlayerProfileResponse) => void;
    const deferred = new Promise<GetMyPlayerProfileResponse>((resolve) => {
      resolveProfile = resolve;
    });
    getMyProfile.mockReturnValue(deferred);

    renderPage();

    expect(screen.getByRole("status", { name: "Cargando datos de juego…" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Añadir club" })).toBeNull();
    resolveProfile(oneClub);
    expect(await screen.findByRole("region", { name: "Night Owls" })).toBeVisible();
    expect(screen.queryByRole("status", { name: "Cargando datos de juego…" })).toBeNull();
  });
});

function renderPage(locale: Locale = "es") {
  return render(
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <QueryTestProvider>
        <PlayerGameAccountsPage />
      </QueryTestProvider>
    </I18nProvider>,
  );
}
