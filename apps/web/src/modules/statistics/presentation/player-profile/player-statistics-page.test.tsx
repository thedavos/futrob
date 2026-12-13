// @vitest-environment jsdom

import type { ReactNode } from "react";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { focusManager } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  GetMyGameProfileQueryInput,
  GetMyGameProfileResponse,
  PlayerGameProfileDto,
} from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  createTestQueryClient,
  QueryTestProvider,
} from "@/shared/presentation/query/query-test-utils.tsx";
import { PlayerStatisticsPage } from "./player-statistics-page.tsx";
import {
  PLAYER_STATISTICS_RANGE,
  gameProfileEmptySampleFixture,
  gameProfileReadyFixture,
  gameProfileUnavailableGoalsFixture,
  gameProfileUnknownOnlyFormFixture,
} from "./player-statistics-page.fixtures.ts";
import { gameProfileQueryFromRange } from "./player-statistics-period.ts";

const getMyGameProfile =
  vi.fn<(query?: GetMyGameProfileQueryInput) => Promise<GetMyGameProfileResponse>>();

vi.mock("@/modules/statistics/presentation/statistics-browser-client.ts", () => ({
  statisticsBrowserClient: {
    getMyGameProfile: (query?: GetMyGameProfileQueryInput) => getMyGameProfile(query),
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    search,
    ...props
  }: {
    to: string;
    children?: ReactNode;
    search?: Record<string, string>;
  }) => (
    <a href={search ? to + "?" + new URLSearchParams(search) : to} {...props}>
      {children}
    </a>
  ),
}));

const playerPlan = vi.fn(async () => ({
  eligible: false,
  active: false,
  personal: false,
  optedIn: false,
}));
const optIn = vi.fn(async (enabled: boolean) => ({
  eligible: true,
  active: enabled,
  personal: false,
  optedIn: enabled,
}));
vi.mock("@/shared/infrastructure/http/browser-sdk-client.ts", () => ({
  browserSdkClient: () => ({ billing: { getPlayerPlan: playerPlan, setPlayerOptIn: optIn } }),
}));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

describe("PlayerStatisticsPage", () => {
  beforeEach(() => {
    vi.stubGlobal("PointerEvent", MouseEvent);
  });

  afterEach(() => {
    cleanup();
    focusManager.setFocused(undefined);
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows a loading state", () => {
    getMyGameProfile.mockReturnValue(new Promise(() => undefined));
    renderPage();
    expect(screen.getByRole("heading", { name: "Mis estadísticas" })).toBeTruthy();
    expect(screen.getByText("Cargando tus estadísticas…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rango de fechas" })).toBeTruthy();
  });

  it("shows a recoverable error", async () => {
    getMyGameProfile.mockRejectedValue(new Error("offline"));
    renderPage();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "No pudimos cargar tus estadísticas.",
    );
  });

  it("asks the player to associate a club", async () => {
    getMyGameProfile.mockResolvedValue({ status: "needs_club" });
    renderPage();
    expect(await screen.findByText("Asocia un club para reconocer tus partidos")).toBeTruthy();
  });

  it("shows free statistics while the plan read is pending", async () => {
    playerPlan.mockReturnValueOnce(new Promise(() => undefined));
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: gameProfileReadyFixture() });
    renderPage();
    expect(await screen.findByRole("heading", { name: "davos282" })).toBeTruthy();
    expect(getMyGameProfile).toHaveBeenCalledTimes(1);
    expect(getMyGameProfile.mock.calls[0]?.[0]?.includeInsights).toBeUndefined();
  });

  it("requests the selected club and default week", async () => {
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: gameProfileReadyFixture() });
    renderPage();
    expect(await screen.findByRole("heading", { name: "davos282" })).toBeTruthy();
    expect(getMyGameProfile).toHaveBeenCalledWith(
      gameProfileQueryFromRange({
        externalClubId: "10754",
        range: PLAYER_STATISTICS_RANGE,
      }),
    );
  });

  it("labels the last sample only while updating dates for the same player, account and club", async () => {
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
    const client = createTestQueryClient();
    const next = { from: "2026-08-13", to: "2026-08-14" };
    function page(scope: string | undefined, period = PLAYER_STATISTICS_RANGE, club = "10754") {
      return (
        <QueryTestProvider client={client}>
          <I18nProvider initialLocale="es">
            <PlayerStatisticsPage
              externalClubId={club}
              scope={scope}
              onPeriodChange={() => undefined}
              period={period}
            />
          </I18nProvider>
        </QueryTestProvider>
      );
    }
    getMyGameProfile
      .mockResolvedValueOnce({ status: "ready", profile: gameProfileReadyFixture() })
      .mockReturnValue(new Promise(() => undefined));
    const view = render(page("player-a/account-1"));
    await screen.findByRole("link", { name: "Ver estos partidos" });
    view.rerender(page("player-a/account-1", next));
    expect(screen.getByText(/Actualizando el periodo/)).toBeTruthy();
    expect(screen.getByText("16–4–8")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Ver estos partidos" })).toBeNull();
    view.rerender(page("player-a/account-2", next));
    expect(screen.queryByText("16–4–8")).toBeNull();
    expect(screen.getByText("Cargando tus estadísticas…")).toBeTruthy();
    view.rerender(page(undefined, next));
    expect(screen.queryByText(/Actualizando el periodo/)).toBeNull();
  });

  it("keeps the club visible while loading and links a new period after it resolves", async () => {
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
    const client = createTestQueryClient();
    const next = { from: "2026-08-13", to: "2026-08-14" };
    function page(period = PLAYER_STATISTICS_RANGE) {
      return (
        <QueryTestProvider client={client}>
          <I18nProvider initialLocale="es">
            <PlayerStatisticsPage
              externalClubId="10754"
              scope="me"
              identity={{ clubName: "Cuervos", imageUrl: null, identifier: "davos282" }}
              onPeriodChange={() => undefined}
              period={period}
            />
          </I18nProvider>
        </QueryTestProvider>
      );
    }
    getMyGameProfile
      .mockResolvedValueOnce({ status: "ready", profile: gameProfileReadyFixture() })
      .mockResolvedValueOnce({ status: "ready", profile: compactProfileFixture() });
    const view = render(page());
    expect(screen.getByText("Cuervos")).toBeTruthy();
    await screen.findByText("16–4–8");
    view.rerender(page(next));
    const link = await screen.findByRole("link", { name: "Ver estos partidos" });
    expect(link.getAttribute("href")).toBe(
      "/player/matches?club=10754&from=2026-08-13&to=2026-08-14",
    );
    expect(screen.queryByText(/Actualizando el periodo/)).toBeNull();
  });

  it("requests a new club without keeping the previous profile", async () => {
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: gameProfileReadyFixture() });
    const view = renderPage({ externalClubId: "10754" });
    expect(await screen.findByRole("heading", { name: "davos282" })).toBeTruthy();

    getMyGameProfile.mockResolvedValue({ status: "ready", profile: compactProfileFixture() });
    view.rerender(
      <QueryTestProvider>
        <I18nProvider initialLocale="es">
          <PlayerStatisticsPage
            externalClubId="44001"
            onPeriodChange={() => undefined}
            period={PLAYER_STATISTICS_RANGE}
          />
        </I18nProvider>
      </QueryTestProvider>,
    );

    expect(await screen.findByText("Delantero · Night Owls · 28 partidos jugados")).toBeTruthy();
    expect(getMyGameProfile).toHaveBeenLastCalledWith(
      gameProfileQueryFromRange({
        externalClubId: "44001",
        range: PLAYER_STATISTICS_RANGE,
      }),
    );
  });

  it("activates an included benefit voluntarily and refreshes the comparison", async () => {
    playerPlan.mockResolvedValueOnce({
      eligible: true,
      active: false,
      personal: false,
      optedIn: false,
    });
    const profile = gameProfileReadyFixture();
    const block = { rating: 7, goals: 1, assists: 0, accuracy: 0.81 };
    getMyGameProfile.mockResolvedValueOnce({ status: "ready", profile }).mockResolvedValue({
      status: "ready",
      profile,
      insights: {
        status: "ready",
        current: { ...block, rating: 8 },
        previous: block,
        roles: [{ role: "attack", rating: 7.5, count: 10 }],
      },
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Activar Player Plus incluido" }));
    expect(optIn).toHaveBeenCalledWith(true);
    expect(await screen.findByText(/Tu valoración media subió/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desactivar beneficio incluido" })).toBeTruthy();
  });

  it("keeps a confirmed opt-out when an earlier focus read finishes late", async () => {
    const active = { active: true, eligible: true, optedIn: true, personal: false };
    let finishRead!: (plan: typeof active) => void;
    const late = new Promise<typeof active>((resolve) => {
      finishRead = resolve;
    });
    playerPlan.mockResolvedValueOnce(active).mockReturnValueOnce(late);
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: gameProfileReadyFixture() });
    const user = userEvent.setup();
    const client = createTestQueryClient();
    renderPage({ client });
    const off = await screen.findByRole("button", { name: "Desactivar beneficio incluido" });
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(playerPlan).toHaveBeenCalledTimes(2));
    await user.click(off);
    await screen.findByRole("button", { name: "Activar Player Plus incluido" });
    await act(async () => {
      finishRead(active);
      await late;
    });
    expect(client.getQueryData(queryKeys.billing.playerPlan())).toMatchObject({
      active: false,
      optedIn: false,
    });
  });

  it("refreshes a previously free profile when a personal grant arrives on focus", async () => {
    getMyGameProfile
      .mockResolvedValueOnce({ status: "ready", profile: gameProfileReadyFixture() })
      .mockResolvedValue({
        status: "ready",
        profile: gameProfileReadyFixture(),
        insights: { status: "partial" },
      });
    const client = createTestQueryClient();
    client.setDefaultOptions({ queries: { staleTime: 30000, retry: false } });
    renderPage({ client });
    await screen.findByRole("heading", { name: "davos282" });
    playerPlan.mockResolvedValueOnce({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    expect(await screen.findByText(/EA devolvió datos incompletos/)).toBeTruthy();
  });

  it("keeps the current free profile when loading Plus fails and retries just the comparison", async () => {
    const profile = gameProfileReadyFixture();
    getMyGameProfile
      .mockResolvedValueOnce({ status: "ready", profile })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ status: "ready", profile, insights: { status: "partial" } });
    const client = createTestQueryClient();
    const user = userEvent.setup();
    renderPage({ client });
    await screen.findByRole("heading", { name: "davos282" });
    client.setQueryData(queryKeys.billing.playerPlan(), {
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    const retry = await screen.findByRole("button", { name: "Reintentar" });
    expect(screen.getByRole("heading", { name: "davos282" })).toBeTruthy();
    await user.click(retry);
    expect(await screen.findByText(/EA devolvió datos incompletos/)).toBeTruthy();
    expect(getMyGameProfile.mock.calls.map(([query]) => query?.includeInsights)).toEqual([
      undefined,
      "true",
      "true",
    ]);
  });

  it("falls back to the newly selected period when only the comparison fails", async () => {
    const client = createTestQueryClient();
    playerPlan.mockResolvedValueOnce({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    const next = { from: "2026-08-13", to: "2026-08-14" };
    function page(period = PLAYER_STATISTICS_RANGE) {
      return (
        <QueryTestProvider client={client}>
          <I18nProvider initialLocale="es">
            <PlayerStatisticsPage
              externalClubId="10754"
              scope="me"
              onPeriodChange={() => undefined}
              period={period}
            />
          </I18nProvider>
        </QueryTestProvider>
      );
    }
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: gameProfileReadyFixture(),
      insights: { status: "partial" },
    });
    const view = render(page());
    await screen.findByText(/EA devolvió datos incompletos/);
    const profile = compactProfileFixture();
    getMyGameProfile.mockImplementation(async (query) => {
      if (query?.includeInsights) throw new Error("offline");
      return {
        status: "ready" as const,
        profile: { ...profile, identity: { ...profile.identity, displayName: "New period" } },
      };
    });
    view.rerender(page(next));
    await screen.findByRole("button", { name: "Reintentar" });
    expect(await screen.findByRole("heading", { name: "New period" })).toBeTruthy();
    expect(screen.queryByText(/EA devolvió datos incompletos/)).toBeNull();
  });

  it("shows partial coverage even when no appearances were returned", async () => {
    playerPlan.mockResolvedValueOnce({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    const profile = gameProfileEmptySampleFixture();
    getMyGameProfile
      .mockResolvedValueOnce({ status: "ready", profile })
      .mockResolvedValue({ status: "ready", profile, insights: { status: "partial" } });
    renderPage();
    expect(await screen.findByText(/EA devolvió datos incompletos/)).toBeTruthy();
    expect(screen.queryByText("Aún no hay apariciones tuyas")).toBeNull();
    const link = screen.getByRole("link", { name: "Ver estos partidos" });
    expect(link.getAttribute("href")).toBe(
      "/player/matches?" + new URLSearchParams({ club: "10754", ...PLAYER_STATISTICS_RANGE }),
    );
  });

  it("retains current statistics with a warning and retries a failed refresh", async () => {
    const client = createTestQueryClient();
    const profile = gameProfileReadyFixture();
    getMyGameProfile.mockResolvedValue({ status: "ready", profile });
    renderPage({ client });
    await screen.findByText("16–4–8");
    getMyGameProfile.mockRejectedValueOnce(
      Object.assign(new Error("unavailable"), { status: 503 }),
    );
    await act(async () => {
      await client.invalidateQueries({
        queryKey: queryKeys.gameData.meGameProfile(
          gameProfileQueryFromRange({ externalClubId: "10754", range: PLAYER_STATISTICS_RANGE }),
        ),
        exact: true,
      });
    });
    const warning = /No pudimos actualizar tus estadísticas/;
    await screen.findByText(warning);
    expect(screen.getByText("16–4–8")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByText(warning)).toBeNull());
    expect(getMyGameProfile).toHaveBeenCalledTimes(3);
  });

  it("keeps Plus on a transient basic refresh failure and clears it on denial", async () => {
    playerPlan.mockResolvedValueOnce({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    const client = createTestQueryClient();
    const profile = gameProfileReadyFixture();
    getMyGameProfile
      .mockResolvedValueOnce({ status: "ready", profile })
      .mockResolvedValue({ status: "ready", profile, insights: { status: "partial" } });
    renderPage({ client });
    const warning = /EA devolvió datos incompletos/;
    await screen.findByText(warning);
    const key = queryKeys.gameData.meGameProfile(
      gameProfileQueryFromRange({ externalClubId: "10754", range: PLAYER_STATISTICS_RANGE }),
    );
    async function fail(status: number) {
      getMyGameProfile.mockRejectedValueOnce(Object.assign(new Error("failed"), { status }));
      await act(async () => {
        await client.invalidateQueries({ queryKey: key, exact: true });
      });
      await waitFor(() => expect(client.getQueryState(key)?.error).toMatchObject({ status }));
    }
    await fail(503);
    expect(screen.getByText(warning)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "davos282" })).toBeTruthy();
    await fail(403);
    await waitFor(() => expect(screen.queryByText(warning)).toBeNull());
    expect(screen.queryByRole("heading", { name: "davos282" })).toBeNull();
  });

  it("hides cached insights on focus if personal access was revoked", async () => {
    playerPlan.mockResolvedValueOnce({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: gameProfileReadyFixture(),
      insights: { status: "partial" },
    });
    renderPage();
    expect(await screen.findByText(/EA devolvió datos incompletos/)).toBeTruthy();
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(screen.queryByText(/EA devolvió datos incompletos/)).toBeNull());
  });

  it("applies a new date range from the filter", async () => {
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: gameProfileReadyFixture() });
    const onPeriodChange = vi.fn();
    const user = userEvent.setup();
    renderPage({ onPeriodChange });

    expect(await screen.findByRole("heading", { name: "davos282" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Rango de fechas" }));
    await user.clear(screen.getByLabelText("Desde"));
    await user.type(screen.getByLabelText("Desde"), "2026-09-01");
    expect(
      screen.getByText("Elige una fecha de inicio anterior o igual a la de fin."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aplicar" }).hasAttribute("disabled")).toBe(true);
    await user.clear(screen.getByLabelText("Desde"));
    await user.type(screen.getByLabelText("Desde"), "2026-08-01");
    await user.clear(screen.getByLabelText("Hasta"));
    await user.type(screen.getByLabelText("Hasta"), "2026-08-07");
    await user.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(onPeriodChange).toHaveBeenCalledWith({ from: "2026-08-01", to: "2026-08-07" });
  });

  it("renders identity, kpis, charts and category profile from played matches", async () => {
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: gameProfileReadyFixture(),
    });
    renderPage();

    expect(await screen.findByRole("heading", { name: "davos282" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Mis estadísticas" })).toBeTruthy();
    expect(screen.getByText("Delantero · Cuervos FC1 · 28 partidos jugados")).toBeTruthy();
    expect(
      [
        ...screen
          .getByRole("region", { name: "Resumen" })
          .querySelectorAll("[data-slot='stat-label']"),
      ].map((label) => label.textContent),
    ).toEqual(["V–E–D", "Rating", "Goles", "Asistencias"]);
    expect(screen.getByText("16–4–8")).toBeTruthy();
    expect(screen.getByText(/de victorias/)).toBeTruthy();
    expect(screen.getByText("11")).toBeTruthy();
    expect(screen.getByText("0,39 por partido")).toBeTruthy();
    // The rating chart is a lazy chunk; under CI coverage it can take longer than 1 s.
    expect(
      await screen.findByRole("heading", { name: "Rating por partido" }, { timeout: 5_000 }),
    ).toBeTruthy();
    expect(screen.getByText("1 sin resultado")).toBeTruthy();
    expect(screen.getAllByText("Sin resultado").length).toBeGreaterThan(0);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("heading", { name: "Récord" })).toBeTruthy();
    expect(screen.getByText("16 victorias")).toBeTruthy();
    expect(screen.getByText("4 empates")).toBeTruthy();
    expect(screen.getByText("8 derrotas")).toBeTruthy();
    expect(screen.getByText("Últimos 5 partidos")).toBeTruthy();
    expect(screen.queryByText("2 victorias · 1 empate · 1 derrota · 1 sin resultado")).toBeNull();
    expect(screen.getByRole("heading", { name: "Atributos" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Desglose" })).toBeNull();
    expect(screen.getByText("Punto fuerte")).toBeTruthy();
    expect(screen.getByText("A mejorar")).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Generales" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Volver al espacio personal" })).toBeNull();
  });

  it("renders a compact fixture without hiding the selected category detail", async () => {
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: compactProfileFixture() });
    renderPage();

    expect(await screen.findByRole("heading", { name: "davos282" })).toBeTruthy();
    expect(screen.getByText("Delantero · Night Owls · 28 partidos jugados")).toBeTruthy();
    expect(await screen.findByText("Ataque")).toBeTruthy();
    expect(screen.getByText("Goles por partido")).toBeTruthy();
    expect(screen.getByText(/0,14 · 4 puntos/)).toBeTruthy();
  });

  it("keeps the form chart when every sample is unknown", async () => {
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: gameProfileUnknownOnlyFormFixture(),
    });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Récord" })).toBeTruthy();
    expect(screen.getByText("2 sin resultado")).toBeTruthy();
    expect(screen.queryByText("Aún no hay partidos para armar tu récord.")).toBeNull();
  });

  it("shows no-data for goals when the average is unavailable", async () => {
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: gameProfileUnavailableGoalsFixture(),
    });
    renderPage();

    expect(await screen.findByRole("heading", { name: "davos282" })).toBeTruthy();
    const goals = screen.getByRole("region", { name: "Resumen" });
    expect(goals.textContent).toContain("Goles");
    expect(goals.textContent).toContain("Sin datos");
    expect(goals.textContent).not.toContain("0,64");
    const emptyValue = goals.querySelector('[data-slot="stat-value"][data-size="empty"]');
    expect(emptyValue?.textContent).toBe("Sin datos");
    expect(emptyValue?.getAttribute("data-tone")).toBe("muted");
  });

  it("explains the EA window when the range has no appearances", async () => {
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: { ...gameProfileReadyFixture(), sampleSize: 0 },
    });
    renderPage();
    expect(await screen.findByText("Aún no hay apariciones tuyas")).toBeTruthy();
    expect(
      screen.getByText(
        "Solo vemos los últimos 50 partidos que EA tiene ahora. Si no hay apariciones en el rango, prueba otras fechas.",
      ),
    ).toBeTruthy();
  });
});

function renderPage(
  options: {
    readonly client?: ReturnType<typeof createTestQueryClient>;
    readonly externalClubId?: string;
    readonly onPeriodChange?: (next: { readonly from: string; readonly to: string }) => void;
  } = {},
) {
  Object.defineProperty(window, "ResizeObserver", {
    writable: true,
    configurable: true,
    value: ResizeObserverStub,
  });
  return render(
    <QueryTestProvider client={options.client}>
      <I18nProvider initialLocale="es">
        <PlayerStatisticsPage
          externalClubId={options.externalClubId ?? "10754"}
          onPeriodChange={options.onPeriodChange ?? (() => undefined)}
          period={PLAYER_STATISTICS_RANGE}
        />
      </I18nProvider>
    </QueryTestProvider>,
  );
}

function compactProfileFixture(): PlayerGameProfileDto {
  const emptyRates = {
    goals: 0.14,
    assists: 0,
    shots: 0,
    passAttempts: 0,
    passesMade: 0,
    tackleAttempts: 0,
    tacklesMade: 0,
    saves: 0,
    yellowCards: 0,
    redCards: 0,
    mvpAwards: 0,
    rating: 6.6,
  };
  const totals = {
    goals: 4,
    assists: 0,
    shots: 0,
    passAttempts: 0,
    passesMade: 0,
    tackleAttempts: 0,
    tacklesMade: 0,
    saves: 0,
    yellowCards: 0,
    redCards: 0,
    mvpAwards: 0,
    rating: 184.8,
  };
  const partial = {
    minutes: false,
    goals: false,
    assists: false,
    shots: false,
    passAttempts: false,
    passesMade: false,
    tackleAttempts: false,
    tacklesMade: false,
    saves: false,
    yellowCards: false,
    redCards: false,
    mvpAwards: false,
    rating: false,
  };
  const summary = {
    matchesPlayed: 28,
    wins: 16,
    draws: 4,
    losses: 8,
    minutes: 2520,
    totals,
    averages: emptyRates,
    partial,
  };
  return {
    sampleSize: 28,
    identity: {
      displayName: "davos282",
      preferredPosition: "forward",
      preferredRole: "attack",
    },
    attributes: [
      {
        category: "attack",
        score: 4,
        components: [
          {
            key: "goalsPerMatch",
            weight: 0.3,
            raw: 0.14,
            rawKind: "perMatch",
            score: 14,
            points: 4,
            confidence: 1,
            sampleCount: 28,
          },
        ],
      },
    ],
    evolution: [
      {
        occurredAt: "2026-08-10T02:00:00.000Z",
        rating: 6.6,
        outcome: "win",
      },
    ],
    summary,
    byTeam: [{ clubId: "club-1", clubName: "Night Owls", ...summary }],
    byPosition: [{ position: "forward", role: "attack", ...summary }],
  };
}
