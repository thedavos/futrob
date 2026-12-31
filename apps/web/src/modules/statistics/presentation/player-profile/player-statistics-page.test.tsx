// @vitest-environment jsdom

import type { ReactNode } from "react";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { focusManager } from "@tanstack/react-query";
import { FutrobApiError } from "@futrob/sdk";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  GetMyGameProfileQueryInput,
  GetMyGameProfileResponse,
  GetMyPlayerInsightsResponse,
  PlayerGameProfileDto,
  PlayerPaymentStatus,
} from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  createTestQueryClient,
  QueryTestProvider,
} from "@/shared/presentation/query/query-test-utils.tsx";
import { accessibleCompetitionFixture } from "@/modules/player-home/presentation/player-home-page.fixtures.ts";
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

const getMyPlayerInsights = vi.fn((): Promise<GetMyPlayerInsightsResponse> =>
  Promise.resolve({ status: "needs_club" }),
);

vi.mock("@/modules/statistics/presentation/statistics-browser-client.ts", () => ({
  statisticsBrowserClient: {
    getMyPlayerInsights: () => getMyPlayerInsights(),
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

const disabledPayments: PlayerPaymentStatus = {
  enabled: false,
  provider: null,
  order: null,
  receipts: [],
  publicKey: null,
};
const playerPayment = vi.fn(async (_command: unknown) => disabledPayments);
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
  browserSdkClient: () => ({
    billing: { playerPayment, getPlayerPlan: playerPlan, setPlayerOptIn: optIn },
  }),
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

    expect(await screen.findByText("Delantero · Night Owls")).toBeTruthy();
    expect(getMyGameProfile).toHaveBeenLastCalledWith(
      gameProfileQueryFromRange({
        externalClubId: "44001",
        range: PLAYER_STATISTICS_RANGE,
      }),
    );
  });

  it("explores sample metrics and positions without requesting Plus data or starting checkout", async () => {
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: gameProfileReadyFixture() });
    playerPayment.mockResolvedValueOnce({ ...disabledPayments, enabled: true, provider: "stripe" });
    const user = userEvent.setup();
    renderPage();
    const preview = within(await screen.findByRole("region", { name: "Player Plus" }));
    expect(await preview.findByText("Datos de ejemplo")).toBeVisible();
    await user.click(preview.getByRole("button", { name: "Asistencias" }));
    expect(preview.getByText("-0,2")).toBeVisible();
    await user.click(preview.getByRole("button", { name: "Pase" }));
    expect(preview.getByText("+7 pp")).toBeVisible();
    await user.click(preview.getByRole("tab", { name: "Posiciones" }));
    const pitch = within(preview.getByRole("group", { name: "Valoración por posición" }));
    await user.click(pitch.getByRole("button", { name: /Defensa/ }));
    expect(
      preview.getByRole("button", { name: /Defensa.*2 partidos/, pressed: true }),
    ).toBeVisible();
    await user.click(preview.getByRole("button", { name: /Centrocampista.*3 partidos/ }));
    expect(pitch.getByRole("button", { name: /Centrocampista/, pressed: true })).toBeVisible();
    await user.click(preview.getByRole("tab", { name: "Rendimiento" }));
    expect(preview.getByRole("button", { name: "Pase", pressed: true })).toBeVisible();
    expect(preview.getByRole("button", { name: "Obtener Player Plus" })).toBeEnabled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(optIn).not.toHaveBeenCalled();
    expect(getMyGameProfile.mock.calls.some(([query]) => query?.includeInsights)).toBe(false);
    expect(playerPayment).toHaveBeenCalledTimes(1);
  });

  it("shows unavailable billing without offering free access", async () => {
    getMyGameProfile.mockResolvedValue({ status: "needs_club" });
    renderPage();
    expect(
      await screen.findByText(/El pago en línea de Player Plus no está disponible/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /prueba|Contratar Player Plus/i })).toBeNull();
  });
  it("only changes the billing country on selection and renews consent for the new route", async () => {
    getMyGameProfile.mockResolvedValue({ status: "needs_club" });
    const enabled = { ...disabledPayments, enabled: true, contactVerified: true };
    playerPayment
      .mockResolvedValueOnce({ ...enabled, provider: "stripe" })
      .mockResolvedValueOnce(enabled)
      .mockResolvedValueOnce({ ...enabled, provider: "paddle" });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Obtener Player Plus" }));
    const country = await screen.findByRole("combobox", { name: /País de facturación/ });
    expect(country).toHaveTextContent("Perú");
    await user.click(screen.getByRole("checkbox", { name: /Acepto los términos/ }));
    await user.click(country);
    const search = await screen.findByPlaceholderText("Buscar país");
    await user.type(search, "zzzz");
    expect(await screen.findByText("No se encontraron países.")).toBeVisible();
    expect(playerPayment).toHaveBeenCalledTimes(1);
    await user.clear(search);
    await user.type(search, "brasil");
    await user.click(screen.getByRole("option", { name: "Brasil" }));
    expect(
      await screen.findByText(/El pago en línea no está disponible en este país/),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /Contratar Player Plus/ })).toBeNull();
    await user.click(country);
    await user.type(await screen.findByPlaceholderText("Buscar país"), "mexico{Enter}");
    expect(await screen.findByText("Pago mensual con Paddle")).toBeVisible();
    expect(country).toHaveTextContent("México");
    const buy = screen.getByRole("button", { name: /Contratar Player Plus/ });
    expect(buy).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /Acepto los términos/ }));
    await user.click(buy);
    await waitFor(() =>
      expect(playerPayment).toHaveBeenCalledWith(
        expect.objectContaining({ action: "checkout", country: "MX", accepted: true }),
      ),
    );
  });
  it("keeps the open checkout when a plan poll fails once", async () => {
    getMyGameProfile.mockResolvedValue({ status: "needs_club" });
    playerPayment.mockResolvedValueOnce({
      ...disabledPayments,
      enabled: true,
      provider: "stripe",
      contactVerified: true,
    });
    const client = createTestQueryClient();
    const user = userEvent.setup();
    renderPage({ client });
    await user.click(await screen.findByRole("button", { name: "Obtener Player Plus" }));
    const terms = await screen.findByRole("checkbox", { name: /Acepto los términos/ });
    await user.click(terms);

    playerPlan.mockRejectedValueOnce(new Error("offline"));
    await act(() => client.invalidateQueries({ queryKey: queryKeys.billing.playerPlan() }));

    expect(client.getQueryState(queryKeys.billing.playerPlan())?.status).toBe("error");
    expect(screen.getByRole("dialog", { name: "Player Plus" })).toBeVisible();
    expect(terms).toBeChecked();
  });

  it("offers a retry instead of an analysis nobody asked for when an active plan's poll fails", async () => {
    const active = { active: true, personal: true, eligible: false, optedIn: false };
    playerPlan.mockResolvedValueOnce(active);
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: gameProfileReadyFixture() });
    const client = createTestQueryClient();
    renderPage({ client });
    const panel = within(await screen.findByRole("region", { name: "Player Plus" }));
    await waitFor(() =>
      expect(client.getQueryState(queryKeys.billing.playerPlan())?.status).toBe("success"),
    );

    playerPlan.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(active);
    await act(() => client.invalidateQueries({ queryKey: queryKeys.billing.playerPlan() }));

    const alert = await panel.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos consultar tu acceso");
    expect(panel.queryByRole("status", { name: /Analizando/ })).toBeNull();
    await userEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(panel.queryByRole("alert")).toBeNull());
  });

  it("requires explicit consent before a standalone USD 3 monthly checkout", async () => {
    getMyGameProfile.mockResolvedValue({ status: "needs_club" });
    playerPayment.mockResolvedValueOnce({
      ...disabledPayments,
      enabled: true,
      provider: "stripe",
      contactVerified: true,
    });
    const user = userEvent.setup();
    renderPage();
    const offer = await screen.findByRole("button", { name: "Obtener Player Plus" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(offer);
    await screen.findByRole("dialog", { name: "Player Plus" });
    const buy = await screen.findByRole("button", { name: "Contratar Player Plus · USD 3/mes" });
    expect(screen.queryByRole("button", { name: /prueba/i })).toBeNull();
    expect(buy.hasAttribute("disabled")).toBe(true);
    await user.click(screen.getByRole("checkbox", { name: /Acepto los términos/ }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(offer);
    const reopened = await screen.findByRole("button", {
      name: "Contratar Player Plus · USD 3/mes",
    });
    expect(reopened).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /Acepto los términos/ }));
    await user.click(reopened);
    await waitFor(() =>
      expect(playerPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "checkout",
          plan: "player_premium",
          country: "PE",
          accepted: true,
        }),
      ),
    );
    expect(playerPayment).not.toHaveBeenCalledWith({ action: "startTrial" });
  });
  it("shows progress and lets the player expand a short period", async () => {
    playerPlan.mockResolvedValueOnce({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: gameProfileReadyFixture(),
      insights: { status: "insufficient", count: 7 },
    });
    renderPage();
    expect(await screen.findByText("7/10")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Ampliar periodo" }));
    expect(await screen.findByLabelText("Desde")).toBeVisible();
  });
  it("distinguishes missing values from zero and shows the selected change in percentage points", async () => {
    playerPlan.mockResolvedValueOnce({
      active: true,
      personal: true,
      eligible: false,
      optedIn: false,
    });
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: gameProfileReadyFixture(),
      insights: {
        status: "ready",
        previous: { rating: 8, goals: null, assists: 0, accuracy: 0.87 },
        current: { rating: 7, goals: 0, assists: 0, accuracy: 0.81 },
        roles: [{ role: "unknown", count: 10, rating: null }],
      },
    });
    renderPage();
    const passes = await screen.findByRole("button", { name: /Precisión de pase.*87.*81/ });
    expect(passes).toHaveTextContent("-6 pp");
    await userEvent.click(passes);
    expect(passes).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: /Goles.*—.*0/ }));
    expect(passes).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Faltan datos para comparar esta métrica.")).toBeVisible();
  });
  it("keeps a pending personal order manageable without offering another checkout", async () => {
    getMyGameProfile.mockResolvedValue({ status: "needs_club" });
    let resolvePayment!: (status: PlayerPaymentStatus) => void;
    playerPayment.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePayment = resolve;
      }),
    );
    renderPage();
    const panel = within(await screen.findByRole("region", { name: "Player Plus" }));
    expect(await panel.findByRole("status", { name: "Consultando la cuenta…" })).toBeVisible();
    expect(panel.queryByText("Datos de ejemplo")).toBeNull();
    expect(panel.queryByText("USD 3/mes")).toBeNull();
    resolvePayment({
      ...disabledPayments,
      enabled: true,
      provider: "stripe",
      order: {
        id: "order-1",
        plan: "player_premium",
        phase: "pending",
        ending: false,
        paidUntil: null,
        canManage: false,
        canCancel: true,
        url: "https://example.com/payment",
      },
    });
    expect(await panel.findByText("Tienes un pago pendiente.")).toBeVisible();
    expect(panel.queryByText("Datos de ejemplo")).toBeNull();
    expect(panel.queryByText("USD 3/mes")).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Gestionar Player Plus" }));
    expect(await screen.findByRole("button", { name: "Continuar pago" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Contratar Player Plus/ })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(playerPayment).toHaveBeenCalledTimes(1);
  });

  it("resets cancellation confirmation when closing management without cancelling", async () => {
    const active = { active: true, personal: true, eligible: false, optedIn: false };
    playerPlan.mockResolvedValueOnce(active).mockResolvedValueOnce(active);
    getMyGameProfile.mockResolvedValue({ status: "needs_club" });
    playerPayment.mockResolvedValueOnce({
      ...disabledPayments,
      enabled: true,
      provider: "stripe",
      order: {
        id: "order-1",
        plan: "player_premium",
        phase: "active",
        ending: false,
        paidUntil: "2027-01-18T12:00:00.000Z",
        canManage: true,
        canCancel: true,
        url: null,
      },
    });
    const user = userEvent.setup();
    renderPage();
    const manage = await screen.findByRole("button", { name: "Gestionar Player Plus" });
    await user.click(manage);
    await user.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(
      await screen.findByRole("button", { name: "Confirmar cancelación inmediata" }),
    ).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(manage);
    expect(await screen.findByRole("button", { name: "Cancelar" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Confirmar cancelación/ })).toBeNull();
    expect(playerPayment).toHaveBeenCalledTimes(1);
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
    expect(await screen.findByText("Datos de ejemplo")).toBeVisible();
    await user.click(await screen.findByRole("button", { name: "Activar Player Plus incluido" }));
    expect(optIn).toHaveBeenCalledWith(true);
    expect(await screen.findByText(/Tu valoración media subió/)).toBeTruthy();
    expect(screen.queryByText("Datos de ejemplo")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Gestionar Player Plus" }));
    expect(
      await screen.findByRole("button", { name: "Desactivar beneficio incluido" }),
    ).toBeTruthy();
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
    await user.click(await screen.findByRole("button", { name: "Gestionar Player Plus" }));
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

  it.each([
    [402, /sin prueba gratuita/],
    [503, /Tus estadísticas gratuitas siguen disponibles/],
  ])("keeps every free statistic when Player Plus answers %i", async (status, notice) => {
    playerPlan.mockResolvedValue({ active: true, personal: true, eligible: false, optedIn: false });
    getMyPlayerInsights.mockRejectedValue(
      new FutrobApiError({ status, body: { code: "x", messageKey: "x" } }),
    );
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: gameProfileReadyFixture(),
      insights: {
        status: "insufficient",
        count: 7,
        required: 10,
        missing: 3,
        periodCovered: false,
      },
    });
    renderPage();
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(screen.getByText("16–4–8")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Atributos" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Últimos 5 partidos" })).toBeTruthy();
    expect(await screen.findByText(/Te faltan 3 partidos jugados/)).toBeTruthy();
    expect(screen.getByText(/no recupera los anteriores/)).toBeTruthy();
    playerPlan.mockResolvedValue({
      eligible: false,
      active: false,
      personal: false,
      optedIn: false,
    });
  });

  it("keeps presets in the draft and selects an inclusive range across months by keyboard", async () => {
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: gameProfileReadyFixture() });
    const onPeriodChange = vi.fn();
    const user = userEvent.setup();
    renderPage({ onPeriodChange });
    const trigger = await screen.findByRole("button", { name: "Rango de fechas" });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Últimos 30 días" }));
    expect(screen.getByText("30 días seleccionados")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(onPeriodChange).not.toHaveBeenCalled();
    await user.click(trigger);
    await user.click(await screen.findByRole("button", { name: /31 de agosto de 2026/ }));
    expect(screen.getByRole("button", { name: "Aplicar" }).hasAttribute("disabled")).toBe(true);
    await user.keyboard("{ArrowRight}{Enter}");
    expect(screen.getByText("2 días seleccionados")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(onPeriodChange).toHaveBeenCalledWith({ from: "2026-08-31", to: "2026-09-01" });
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
    expect(screen.getByText("7 días seleccionados")).toBeTruthy();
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
    expect(screen.getByText("Delantero · Cuervos FC1")).toBeTruthy();
    expect(screen.getByText("28 partidos jugados")).toBeTruthy();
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
    expect(screen.getByRole("heading", { name: "Últimos 5 partidos" })).toBeTruthy();
    expect(screen.getByText("16 victorias")).toBeTruthy();
    expect(screen.getByText("4 empates")).toBeTruthy();
    expect(screen.getByText("8 derrotas")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Atributos" })).toBeTruthy();
    expect(screen.getByText("Punto fuerte")).toBeTruthy();
  });

  it("renders a compact fixture without hiding the selected category detail", async () => {
    getMyGameProfile.mockResolvedValue({ status: "ready", profile: compactProfileFixture() });
    renderPage();

    expect(await screen.findByRole("heading", { name: "davos282" })).toBeTruthy();
    expect(screen.getByText("Delantero · Night Owls")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Ataque 4" })).toBeTruthy();
    expect(screen.getByText("Goles por partido")).toBeTruthy();
    expect(screen.getByText("0,14").textContent).toContain("4 puntos");
  });

  it("keeps recent appearances when every result is unknown", async () => {
    getMyGameProfile.mockResolvedValue({
      status: "ready",
      profile: gameProfileUnknownOnlyFormFixture(),
    });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Partidos recientes" })).toBeTruthy();
    expect(screen.getByText("2 sin resultado")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Partidos recientes" })).toBeTruthy();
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

  it.each([
    ["an EA club without matches", { status: "ready", profile: gameProfileEmptySampleFixture() }],
    ["no EA club", { status: "needs_club" }],
    ["no EA account", { status: "needs_game_account" }],
  ] satisfies [string, GetMyGameProfileResponse][])(
    "links the official figures of finished manual competitions with %s",
    async (_, response) => {
      getMyGameProfile.mockResolvedValue(response);
      const client = createTestQueryClient();
      const manual = { resultSource: "manual", manualPlayerStatsEnabled: true } as const;
      client.setQueryData(queryKeys.competitions.mine(), {
        competitions: [
          accessibleCompetitionFixture({
            ...manual,
            id: "ended",
            name: "Copa Barrio",
            status: "finished",
          }),
          accessibleCompetitionFixture({ ...manual, id: "draft", status: "draft" }),
          accessibleCompetitionFixture({ id: "ea", name: "Liga EA" }),
        ],
      });
      renderPage({ client });

      const section = await screen.findByRole("region", {
        name: "Estadísticas oficiales de tus competiciones",
      });
      const links = within(section).getAllByRole("link");
      expect(links).toHaveLength(1);
      expect(links[0]!.textContent).toContain("Copa Barrio");
      expect(links[0]!.getAttribute("href")).toBe("/player/competitions/$competitionId/stats");
    },
  );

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
