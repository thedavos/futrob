// @vitest-environment jsdom

import type { ReactNode } from "react";
import { QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { GetMyPlayerProfileResponse } from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { PlayerEaClubsPage } from "./player-ea-clubs-page.tsx";

const getMyProfile = vi.fn<() => Promise<GetMyPlayerProfileResponse>>();

vi.mock("./teams-browser-client.ts", () => ({
  teamsBrowserClient: {
    getMyProfile: () => getMyProfile(),
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

describe("PlayerEaClubsPage", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists associated clubs with crests and links to game data", async () => {
    getMyProfile.mockResolvedValue({
      profile: { id: "p1", createdAt: "2026-08-01T00:00:00.000Z" },
      gameAccounts: [],
      externalClubs: [
        {
          playerProfileId: "p1",
          providerKey: "ea-clubs",
          externalClubId: "10754",
          externalClubName: "Night Owls",
          platform: "common-gen5",
          gameEdition: "fc26",
          imageUrl: "https://example.com/crest.png",
          associatedAt: "2026-08-01T12:00:00.000Z",
        },
        {
          playerProfileId: "p1",
          providerKey: "ea-clubs",
          externalClubId: "22110",
          externalClubName: "Fera",
          platform: "ps5",
          gameEdition: "fc26",
          imageUrl: null,
          associatedAt: "2026-08-01T11:00:00.000Z",
        },
      ],
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Clubes EA" })).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Night Owls" })).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Fera" })).toBeTruthy();
    });
    expect(screen.getByText(/Club EA · ID 10754/)).toBeTruthy();
    expect(screen.getByText(/Club EA · ID 22110/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gestionar en Datos de juego" })).toHaveAttribute(
      "href",
      "/player/game-accounts",
    );
    expect(document.querySelector('[data-slot="club-crest-image"]')).toBeTruthy();
  });

  it("renders the new crest image when imageUrl changes after an earlier load error", async () => {
    const baseClub = {
      playerProfileId: "p1",
      providerKey: "ea-clubs" as const,
      externalClubId: "10754",
      externalClubName: "Night Owls",
      platform: "common-gen5",
      gameEdition: "fc26",
      associatedAt: "2026-08-01T12:00:00.000Z",
    };
    getMyProfile
      .mockResolvedValueOnce({
        profile: { id: "p1", createdAt: "2026-08-01T00:00:00.000Z" },
        gameAccounts: [],
        externalClubs: [{ ...baseClub, imageUrl: "https://example.com/broken-crest.png" }],
      })
      .mockResolvedValueOnce({
        profile: { id: "p1", createdAt: "2026-08-01T00:00:00.000Z" },
        gameAccounts: [],
        externalClubs: [{ ...baseClub, imageUrl: "https://example.com/updated-crest.png" }],
      });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <QueryTestProvider client={queryClient}>
          <PlayerEaClubsPage />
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

  it("localizes copy and dates in English without Spanish leakage", async () => {
    getMyProfile.mockResolvedValue({
      profile: { id: "p1", createdAt: "2026-08-01T00:00:00.000Z" },
      gameAccounts: [],
      externalClubs: [
        {
          playerProfileId: "p1",
          providerKey: "ea-clubs",
          externalClubId: "10754",
          externalClubName: "Night Owls",
          platform: "common-gen5",
          gameEdition: "fc26",
          imageUrl: null,
          associatedAt: "2026-08-01T12:00:00.000Z",
        },
      ],
    });

    renderPage("en");

    expect(await screen.findByRole("heading", { name: "Night Owls" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "EA Clubs" })).toBeTruthy();
    expect(screen.getByText("View the EA clubs linked to your profile.")).toBeTruthy();
    expect(screen.getByText(/EA club · ID 10754 · Linked on/)).toBeTruthy();
    expect(screen.getByText(/Aug/)).toBeTruthy();
    expect(screen.queryByText(/Asociado el/)).toBeNull();
    expect(screen.getByRole("button", { name: "Manage in Game data" })).toHaveAttribute(
      "href",
      "/player/game-accounts",
    );
  });

  it("shows only RetryAlert on error and recovers when retrying", async () => {
    getMyProfile
      .mockRejectedValueOnce(futrobApiError(500, "api.internal_error"))
      .mockResolvedValue({
        profile: { id: "p1", createdAt: "2026-08-01T00:00:00.000Z" },
        gameAccounts: [],
        externalClubs: [
          {
            playerProfileId: "p1",
            providerKey: "ea-clubs",
            externalClubId: "10754",
            externalClubName: "Night Owls",
            platform: "common-gen5",
            gameEdition: "fc26",
            imageUrl: null,
            associatedAt: "2026-08-01T12:00:00.000Z",
          },
        ],
      });

    renderPage();

    expect(
      await screen.findByText(
        "No se pudieron cargar los clubes. Comprueba la conexión e inténtalo de nuevo.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Sin clubes asociados" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("heading", { name: "Night Owls" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("shows empty state when no club is associated", async () => {
    getMyProfile.mockResolvedValue({
      profile: { id: "p1", createdAt: "2026-08-01T00:00:00.000Z" },
      gameAccounts: [],
      externalClubs: [],
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Sin clubes asociados")).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: "Ir al espacio personal" })).toBeTruthy();
  });

  it("announces loading outside the busy skeleton list and clears it on resolution", async () => {
    let resolveProfile!: (value: GetMyPlayerProfileResponse) => void;
    const deferred = new Promise<GetMyPlayerProfileResponse>((resolve) => {
      resolveProfile = resolve;
    });
    getMyProfile.mockReturnValue(deferred);

    renderPage();

    // The region mounts empty and receives the message afterwards, so it is announced.
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    await waitFor(() => expect(status.textContent).toBe("Cargando clubes…"));
    expect(status.closest("[aria-busy='true']")).toBeNull();

    const busyList = document.querySelector("[aria-busy='true']");
    expect(busyList).not.toBeNull();
    expect(busyList?.contains(status)).toBe(false);

    const bones = busyList?.querySelectorAll("[data-slot='skeleton']") ?? [];
    expect(bones.length).toBeGreaterThan(0);
    for (const bone of bones) {
      expect(bone.getAttribute("aria-hidden")).toBe("true");
    }
    expect(busyList?.querySelectorAll("a, button, [tabindex]:not([tabindex='-1'])")).toHaveLength(
      0,
    );
    expect(screen.queryByRole("heading", { name: "Night Owls" })).toBeNull();
    expect(screen.queryByText("Sin clubes asociados")).toBeNull();

    resolveProfile({
      profile: { id: "p1", createdAt: "2026-08-01T00:00:00.000Z" },
      gameAccounts: [],
      externalClubs: [
        {
          playerProfileId: "p1",
          providerKey: "ea-clubs",
          externalClubId: "10754",
          externalClubName: "Night Owls",
          platform: "common-gen5",
          gameEdition: "fc26",
          imageUrl: null,
          associatedAt: "2026-08-01T12:00:00.000Z",
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Night Owls" })).toBeTruthy();
    });
    expect(screen.getByRole("status")).toBe(status);
    expect(status.textContent).toBe("");
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
    expect(document.querySelector("[data-slot='skeleton']")).toBeNull();
  });
});

function renderPage(locale: Locale = "es") {
  return render(
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <QueryTestProvider>
        <PlayerEaClubsPage />
      </QueryTestProvider>
    </I18nProvider>,
  );
}
