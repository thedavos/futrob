import { AppState, Platform, Share, type AppStateStatus } from "react-native";
import Svg from "react-native-svg";
import type { QueryClient } from "@tanstack/react-query";
import { act, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as SecureStore from "expo-secure-store";
import * as Sharing from "expo-sharing";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { clearSession, getSessionGeneration, saveSession } from "@/modules/identity/session-store";
import { rememberPersonalClub } from "@/modules/navigation/personal-club";
import { gameProfile, lastMatch, profile } from "@/modules/player-home/player-home.fixtures";
import {
  createMobileQueryClient,
  DEFAULT_QUERY_STALE_TIME_MS,
} from "@/modules/query/create-query-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { theme } from "@/theme/theme";
import { writtenFiles } from "../../../test/expo-file-system";
import { currentLocation } from "../../../test/expo-router";
import { apiError, installFakeApi } from "../../../test/fake-api";
import { cleanupApp, renderApp } from "../../../test/render-app";
import {
  cardResponse,
  comparison,
  completeScope,
  insights,
  partialScope,
  teammateComparison,
} from "./player-insights.fixtures";

const json = (data: unknown) => () => Response.json(data);

const FREE = { active: false, personal: false, eligible: false, optedIn: false };
const PERSONAL = { active: true, personal: true, eligible: false, optedIn: false };
const ORGANIZER_BENEFIT = { active: true, personal: false, eligible: true, optedIn: true };

const INSIGHTS = "/players/me/insights";
const TEAMMATE = "/players/me/insights/teammates/mate-1";
const CARD = "/players/me/insights/card";

function insightsApi(plan: typeof FREE) {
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
    "/players/me/recent-matches/ea-clubs/ea-1": json({ status: "ready", match: lastMatch }),
    "/players/me/plan": json(plan),
    "/players/me/game-profile": (url) =>
      Response.json({
        status: "ready",
        profile: gameProfile,
        ...(url.searchParams.has("includeInsights") ? { insights: comparison } : {}),
      }),
    [INSIGHTS]: json(insights),
    [TEAMMATE]: json(teammateComparison),
    [CARD]: json(cardResponse),
  });
}

const notInPlan = () =>
  Response.json(
    {
      code: "analytics.player_insights_not_in_plan",
      messageKey: "errors.analytics.player_insights_not_in_plan",
      requestId: "8ef98de4-a8ab-4e88-a864-b36857421667",
    },
    { status: 402 },
  );

function switchLanguage() {
  const { result, unmount } = renderHook(() => useMobileCopy());
  act(() => result.current.toggleLanguage());
  unmount();
}

async function openTab(name: string) {
  const user = userEvent.setup();
  if (name === "7 días") await user.click(await screen.findByRole("button", { name: "Periodo" }));
  await user.click(await screen.findByRole("tab", { name }));
  return user;
}

const protectedQueries = (client: QueryClient) =>
  client
    .getQueryCache()
    .findAll({ queryKey: mobileQueryKeys.playerPlus(getSessionGeneration()) })
    .filter((query) => query.state.data !== undefined);

/** Lets a test return the app to the foreground, where the plan is read again. */
function foreground() {
  const listeners = new Set<(state: AppStateStatus) => void>();
  vi.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    listeners.add(listener);
    return { remove: () => void listeners.delete(listener) };
  });
  return () => {
    act(() => {
      for (const listener of [...listeners]) listener("active");
    });
  };
}

/** Exports what the preview draws at that moment, so a test can tell one design from another. */
function drawPreviewAsImage() {
  vi.spyOn(Svg.prototype, "toDataURL").mockImplementation((callback) => {
    callback(btoa(unescape(encodeURIComponent(cardPreview().innerHTML))));
  });
}

const cardPreview = () => screen.getByRole("img", { name: /davos282/ });

const platform = Platform.OS;

beforeEach(async () => {
  await saveSession({
    token: "session-token",
    user: { id: "actor-1", name: "Davos", email: "davos@example.com" },
  });
});

afterEach(async () => {
  cleanupApp();
  Platform.OS = platform;
  writtenFiles.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await clearSession();
  await SecureStore.deleteItemAsync("futrob.mobile.language");
  vi.unstubAllGlobals();
});

describe("Player Plus access", () => {
  it("lets a free player explore sample chemistry and return without buying or fetching insights", async () => {
    const api = insightsApi(FREE);
    renderApp("/player/statistics");

    expect(await screen.findByLabelText("MVP: 1")).toBeInTheDocument();
    await waitFor(() =>
      expect(api.requests.some(({ path }) => path === "/players/me/plan")).toBe(true),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Descubre Player Plus" }));
    expect(await screen.findByText("Datos de ejemplo")).toBeInTheDocument();
    expect(screen.getByText("8 victorias en 10 partidos")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Qué incluye Player Plus" }));
    expect(screen.getByText("Química con compañeros")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/USD|comprar|contratar/i);
    await user.click(screen.getByRole("button", { name: "Volver a mis estadísticas" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByLabelText("MVP: 1")).toBeInTheDocument();
    expect(api.requests.some(({ path }) => path.startsWith(INSIGHTS))).toBe(false);
  });

  it("opens the player analysis menu and returns from regularity to the menu and statistics", async () => {
    insightsApi(PERSONAL);
    renderApp("/player/statistics?plus=1");
    expect(await screen.findByText("Rating medio de tus últimos 5")).toBeInTheDocument();
    expect(screen.getByText("7,4")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /^Regularidad/ }));
    expect(await screen.findByText("Consistencia")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Racha actual: 2, 2 partidos/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mis análisis" }));
    expect(await screen.findByText("Tus análisis")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Volver a mis estadísticas" }));
    expect(await screen.findByRole("heading", { name: "Mis estadísticas" })).toBeInTheDocument();
  });
  it.each([
    ["a personal subscription", PERSONAL],
    ["the organizer benefit", ORGANIZER_BENEFIT],
  ])("opens every analysis with %s, still without a purchase", async (_name, plan) => {
    insightsApi(plan);
    renderApp("/player/statistics");

    expect(await screen.findByRole("tab", { name: "Informe" })).toBeInTheDocument();
    expect(screen.getByLabelText("MVP: 1")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/USD|precio|suscri|comprar|contratar/i);
  });

  it("drops the protected answers when access is revoked and keeps the free statistics", async () => {
    const refocus = foreground();
    const api = insightsApi(PERSONAL);
    const queryClient = createMobileQueryClient();
    renderApp("/player/statistics", { queryClient });
    await openTab("Informe");
    await screen.findByText("Resumen del periodo");
    expect(protectedQueries(queryClient)).toHaveLength(2);

    api.routes["/players/me/plan"] = json(FREE);
    refocus();

    await waitFor(() => expect(screen.queryByText("Resumen del periodo")).toBeNull());
    expect(protectedQueries(queryClient)).toEqual([]);
    expect(screen.queryByRole("tab", { name: "Informe" })).toBeNull();
    expect(screen.getByLabelText("MVP: 1")).toBeInTheDocument();
  });

  it("treats a 402 as lost access: free statistics stay and nothing protected is kept", async () => {
    const api = insightsApi(PERSONAL);
    api.routes[INSIGHTS] = notInPlan;
    const queryClient = createMobileQueryClient();
    renderApp("/player/statistics", { queryClient });
    await openTab("Informe");

    await waitFor(() => expect(screen.queryByRole("tab", { name: "Informe" })).toBeNull());
    expect(protectedQueries(queryClient)).toEqual([]);
    expect(screen.getByLabelText("MVP: 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("drops one club's analysis when the player moves to another", async () => {
    const api = insightsApi(PERSONAL);
    const clubs: (string | null)[] = [];
    api.routes[INSIGHTS] = (url) => {
      clubs.push(url.searchParams.get("externalClubId"));
      return Response.json(insights);
    };
    const queryClient = createMobileQueryClient();
    renderApp("/player/statistics", { queryClient });
    await openTab("Informe");
    await screen.findByText("Resumen del periodo");

    act(() => rememberPersonalClub("club-maderas"));
    // A new club starts from the first tab.
    expect(
      await screen.findByRole("tab", { name: "Comparación", selected: true }),
    ).toBeInTheDocument();
    await waitFor(() => {
      const kept = protectedQueries(queryClient).map(({ queryKey }) => JSON.stringify(queryKey));
      expect(kept).toHaveLength(1);
      expect(kept[0]).toContain("club-maderas");
    });
    await openTab("Informe");
    await screen.findByText("Resumen del periodo");
    expect(clubs).toEqual(["club-cuervos", "club-maderas"]);
  });

  it("keeps free statistics when an analysis fails, then retries it", async () => {
    const api = insightsApi(PERSONAL);
    api.routes[INSIGHTS] = () => apiError(503);
    renderApp("/player/statistics");
    const user = await openTab("Informe");

    const retry = await screen.findByRole("button", { name: "Reintentar" });
    expect(screen.getByLabelText("MVP: 1")).toBeInTheDocument();
    api.routes[INSIGHTS] = json(insights);
    await user.click(retry);
    expect(await screen.findByText("Resumen del periodo")).toBeInTheDocument();
  });

  it.each([
    ["Informe", INSIGHTS, () => screen.findByText("Resumen del periodo")],
    ["Tarjeta", CARD, () => screen.findByRole("img", { name: /davos282/ })],
    [
      "Compañeros",
      TEAMMATE,
      async () => {
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: /^Lucho10/ }));
        return screen.findByText("Tú y Lucho10");
      },
    ],
  ])("reads %s again on return to the app once it is stale", async (tab, path, opened) => {
    const refocus = foreground();
    const api = insightsApi(PERSONAL);
    renderApp("/player/statistics", { queryClient: createMobileQueryClient() });
    await openTab(tab);
    await opened();
    const reads = () => api.requests.filter((request) => request.path === path).length;
    const plans = () => api.requests.filter(({ path: p }) => p === "/players/me/plan").length;
    expect(reads()).toBe(1);

    const plansBefore = plans();
    refocus();
    await waitFor(() => expect(plans()).toBeGreaterThan(plansBefore));
    expect(reads()).toBe(1);

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + DEFAULT_QUERY_STALE_TIME_MS });
    refocus();
    await waitFor(() => expect(reads()).toBe(2));
  });
});

describe("Form comparison", () => {
  it("reads each change with its sign and unit, and keeps unknown positions apart", async () => {
    insightsApi(PERSONAL);
    renderApp("/player/statistics");

    expect(
      await screen.findByLabelText("Rating promedio: antes 7, ahora 7,4, cambio +0,4"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Goles: antes 5, ahora 4, cambio −1")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Precisión de pase: antes 70 %, ahora 80 %, cambio +10 p. p."),
    ).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: "Posiciones" }));
    expect(screen.getByText("Sin posición")).toBeInTheDocument();
  });

  it("keeps a missing assist total distinct from a five-match block with none", async () => {
    const api = insightsApi(PERSONAL);
    api.routes["/players/me/game-profile"] = json({
      status: "ready",
      profile: gameProfile,
      insights: {
        ...comparison,
        current: { ...comparison.current, assists: null },
        previous: { ...comparison.previous, assists: 0 },
        delta: { ...comparison.delta, assists: null },
      },
    });
    renderApp("/player/statistics");
    expect(await screen.findByLabelText("Asistencias: antes 0, ahora —")).toBeInTheDocument();
  });

  it("explains the missing appearances and widens the period", async () => {
    const api = insightsApi(PERSONAL);
    const periods: boolean[] = [];
    api.routes["/players/me/game-profile"] = (url) => {
      const bounded = url.searchParams.has("from") && url.searchParams.has("to");
      if (!url.searchParams.has("includeInsights")) {
        periods.push(bounded);
        return Response.json({ status: "ready", profile: gameProfile });
      }
      return Response.json({
        status: "ready",
        profile: gameProfile,
        insights: bounded
          ? { status: "insufficient", count: 7, required: 10, missing: 3, periodCovered: false }
          : comparison,
      });
    };
    renderApp("/player/statistics");
    const user = await openTab("7 días");

    expect(await screen.findByText("Tienes 7 de 10. Faltan 3.")).toBeInTheDocument();
    expect(screen.getByText(/EA no conserva el inicio del periodo/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver todos los recientes" }));

    expect(await screen.findByLabelText(/^Rating promedio: antes 7/)).toBeInTheDocument();
    expect(periods.slice(0, 2)).toEqual([false, true]);
  });

  it("offers every recent match when the chosen period has none", async () => {
    const api = insightsApi(FREE);
    api.routes["/players/me/game-profile"] = (url) =>
      Response.json({
        status: "ready",
        profile: url.searchParams.has("from")
          ? { ...gameProfile, summary: { ...gameProfile.summary, matchesPlayed: 0 } }
          : gameProfile,
      });
    renderApp("/player/statistics");
    const user = await openTab("7 días");

    // A free profile does not say whether EA's window covers the period.
    expect(
      await screen.findByText("No encontramos apariciones en los datos de EA para este periodo"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver todos los recientes" }));
    expect(await screen.findByLabelText("MVP: 1")).toBeInTheDocument();
  });

  it.each([
    [false, "No encontramos apariciones en los datos de EA para este periodo"],
    [true, "No jugaste en este periodo"],
  ])("only claims an absence when the window covers it (%s)", async (periodCovered, title) => {
    const api = insightsApi(PERSONAL);
    const empty = { ...gameProfile, summary: { ...gameProfile.summary, matchesPlayed: 0 } };
    api.routes["/players/me/game-profile"] = (url) =>
      Response.json({
        status: "ready",
        profile: empty,
        ...(url.searchParams.has("includeInsights")
          ? {
              insights: {
                status: "insufficient",
                count: 0,
                required: 10,
                missing: 10,
                periodCovered,
              },
            }
          : {}),
      });
    renderApp("/player/statistics");
    await openTab("7 días");

    expect(await screen.findByText("Tienes 0 de 10. Faltan 10.")).toBeInTheDocument();
    expect(screen.getByText(title)).toBeInTheDocument();
    if (!periodCovered) expect(screen.queryByText("No jugaste en este periodo")).toBeNull();
  });
});

describe("Performance report", () => {
  it("backs each conclusion with its figure and opens the best match", async () => {
    insightsApi(PERSONAL);
    renderApp("/player/statistics");
    const user = await openTab("Informe");

    expect(await screen.findByText("Conversión de tiros · 37,5 %")).toBeInTheDocument();
    expect(screen.getByText(/^Ataque · 16 intentos · 8 partidos/)).toBeInTheDocument();
    expect(
      screen.getByText("Es una fortaleza en ataque. Referencia para mantenerla: 30 %."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Descarga de cara antes de girarte hasta llegar al 75 % de acierto."),
    ).toBeInTheDocument();
    expect(screen.getByText("EA no envió este dato")).toBeInTheDocument();
    // A partial assist count cannot be presented as a whole-period average.
    expect(screen.queryByText(/goles o asistencias por partido/)).toBeNull();
    // Assists were reported in 6 of the 8 matches.
    expect(screen.getByLabelText("Asistencias: 3, 6 de 8 partidos")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^vs MADERAS FC, Rating 9,4 · 6–0/ }));
    expect(currentLocation()?.pathname).toBe("/player/matches/ea-clubs/ea-1");
  });

  it.each([true, false])(
    "labels a complete contribution average according to the API strength finding (%s)",
    async (strength) => {
      const api = insightsApi(PERSONAL);
      const [first] = insights.findings.strengths;
      if (!first) throw new Error("A strength is required for this scenario");
      const contribution = {
        ...first,
        metric: "goalInvolvementsPerMatch",
        unit: "per_match",
        value: 1.25,
        attempts: null,
        recommendation: {
          ...first.recommendation,
          metric: "goalInvolvementsPerMatch",
          unit: "per_match",
          current: 1.25,
          target: 1,
        },
      };
      api.routes[INSIGHTS] = json({
        ...insights,
        report: { ...insights.report, assists: { total: 4, sampleCount: 8, perMatch: 0.5 } },
        findings: { ...insights.findings, strengths: strength ? [contribution] : [first] },
      });
      renderApp("/player/statistics");
      await openTab("Informe");
      expect(await screen.findByText("1,25 goles o asistencias por partido")).toBeInTheDocument();
      expect(screen.getByText(strength ? "Punto fuerte" : "Tu promedio")).toBeInTheDocument();
      expect(screen.queryByText(strength ? "Tu promedio" : "Punto fuerte")).toBeNull();
    },
  );

  it("distinguishes a complete goalless period from a missing contribution average", async () => {
    const api = insightsApi(PERSONAL);
    const none = { total: 0, sampleCount: 8, perMatch: 0 };
    api.routes[INSIGHTS] = json({
      ...insights,
      report: { ...insights.report, goals: none, assists: none, bestMatch: null },
      findings: { ...insights.findings, strengths: [] },
    });
    renderApp("/player/statistics");
    await openTab("Informe");
    expect(await screen.findByText("0 goles o asistencias por partido")).toBeInTheDocument();
    expect(screen.queryByText("Punto fuerte")).toBeNull();
  });

  it("says a best match has no score instead of printing null or 0–0", async () => {
    const api = insightsApi(PERSONAL);
    api.routes[INSIGHTS] = json({
      ...insights,
      scope: partialScope,
      report: {
        ...insights.report,
        bestMatch: {
          ...insights.report.bestMatch,
          outcome: "unknown",
          goalsFor: null,
          goalsAgainst: null,
        },
      },
    });
    renderApp("/player/statistics");
    await openTab("Informe");

    const best = await screen.findByRole("button", { name: /^vs MADERAS FC/ });
    expect(best).toHaveTextContent("Sin marcador de EA");
    expect(best).not.toHaveTextContent(/null|0–0/);
    expect(screen.getByText("Datos incompletos")).toBeInTheDocument();
    expect(screen.getByText("Faltan alineaciones de 2 partidos.")).toBeInTheDocument();
    expect(screen.getByText(/EA ya no conserva el inicio de este periodo/)).toBeInTheDocument();
  });
});

describe("Teammates", () => {
  it("opens chemistry and the comparison sample without losing the selected teammate", async () => {
    insightsApi(PERSONAL);
    renderApp("/player/statistics?plus=1");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /^Compañeros/ }));
    await user.click(await screen.findByRole("button", { name: "Química" }));
    expect(await screen.findByText(/Es una asociación, no una causa/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Química" }));
    await user.click(screen.getByRole("button", { name: /^Lucho10, 6 partidos juntos/ }));
    const details = await screen.findByRole("button", { name: "Tú y Lucho10" });
    await user.click(details);
    expect(
      screen.getByLabelText("Precisión de pase: tú 80 %, Lucho10 80 %. Muestra: 4 de 6 partidos"),
    ).toBeInTheDocument();
    await user.click(details);
    expect(screen.getByRole("button", { name: "Cambiar compañero" })).toBeInTheDocument();
  });

  it("highlights the best pair and compares shared matches with each metric's sample", async () => {
    insightsApi(PERSONAL);
    renderApp("/player/statistics");
    const user = await openTab("Compañeros");

    expect(await screen.findByText("Tu mejor pareja")).toBeInTheDocument();
    expect(screen.getByText(/Es una asociación, no una causa/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Lucho10, 6 partidos juntos/ }));

    expect(await screen.findByText("Tú y Lucho10")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Precisión de pase: tú 80 %, Lucho10 80 %. Muestra: 4 de 6 partidos"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/^Conversión de tiros: tú 0 intentos, Lucho10 0 intentos/),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/^Paradas por partido: tú sin dato, Lucho10 sin dato/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Pase: tú 70, Lucho10 85")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Quitar comparación" }));
    expect(await screen.findByText("Tu mejor pareja")).toBeInTheDocument();
  });

  it("switches to another teammate", async () => {
    const api = insightsApi(PERSONAL);
    api.routes["/players/me/insights/teammates/mate-2"] = json({
      ...teammateComparison,
      teammateId: "mate-2",
      teammate: { ...teammateComparison.teammate, displayName: "Rama" },
    });
    renderApp("/player/statistics");
    const user = await openTab("Compañeros");
    await user.click(await screen.findByRole("button", { name: /^Lucho10/ }));
    await user.click(await screen.findByRole("button", { name: "Cambiar compañero" }));
    await user.click(await screen.findByRole("button", { name: /^Rama/ }));

    expect(await screen.findByText("Tú y Rama")).toBeInTheDocument();
  });

  it("does not claim they never played together when EA's window has gaps", async () => {
    const api = insightsApi(PERSONAL);
    api.routes[TEAMMATE] = json({ status: "teammate_not_found", scope: partialScope });
    renderApp("/player/statistics");
    const user = await openTab("Compañeros");
    await user.click(await screen.findByRole("button", { name: /^Lucho10/ }));

    expect(await screen.findByText("No encontramos partidos juntos")).toBeInTheDocument();
    expect(screen.getByText("Faltan alineaciones de 2 partidos.")).toBeInTheDocument();
    expect(screen.getByText(/EA ya no conserva el inicio de este periodo/)).toBeInTheDocument();
    expect(screen.queryByText("No hay partidos juntos en este periodo")).toBeNull();
    expect(screen.getByRole("button", { name: "Quitar comparación" })).toBeInTheDocument();
  });

  it("confirms the absence when the window is complete", async () => {
    const api = insightsApi(PERSONAL);
    api.routes[TEAMMATE] = json({ status: "teammate_not_found", scope: completeScope });
    renderApp("/player/statistics");
    const user = await openTab("Compañeros");
    await user.click(await screen.findByRole("button", { name: /^Lucho10/ }));

    expect(await screen.findByText("No hay partidos juntos en este periodo")).toBeInTheDocument();
    expect(screen.queryByText("Datos incompletos")).toBeNull();
  });
});

describe("Streaks and consistency", () => {
  const measured = {
    status: "ready",
    formula: "population_standard_deviation",
    deviation: 0.62,
    mean: 7.2,
    lowest: 6,
    highest: 9.4,
    sampleCount: 8,
    required: 5,
  } as const;

  it("keeps the three current streaks visible when expanding and collapsing records", async () => {
    const api = insightsApi(PERSONAL);
    api.routes[INSIGHTS] = json({ ...insights, consistency: measured });
    const user = userEvent.setup();
    renderApp("/player/statistics?plus=1");
    await user.click(await screen.findByRole("button", { name: /^Regularidad/ }));
    const details = await screen.findByRole("button", { name: "Rachas" });
    expect(screen.getByText("Victorias seguidas")).toBeInTheDocument();
    expect(screen.getByText("Partidos marcando")).toBeInTheDocument();
    expect(screen.getByText("Partidos asistiendo")).toBeInTheDocument();
    expect(screen.queryByText("Partidos sin perder")).toBeNull();
    await user.click(details);
    expect(screen.getByLabelText("Mínimo y máximo: 6 – 9,4")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mejor: 3, Al menos 3 partidos/)).toBeInTheDocument();
    await user.click(details);
    expect(screen.queryByLabelText(/Mínimo y máximo/)).toBeNull();
    expect(screen.getByLabelText(/^Racha actual: 2, 2 partidos/)).toBeInTheDocument();
  });

  it("tells a known zero from an unknown streak and explains a short sample", async () => {
    insightsApi(PERSONAL);
    renderApp("/player/statistics");
    await openTab("Rachas");

    expect(await screen.findByText(/Récords de los partidos recientes/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mejor: 3, Al menos 3 partidos · /)).toBeInTheDocument();
    expect(screen.getByLabelText("Racha actual: 0, Sin racha")).toBeInTheDocument();
    expect(screen.getByLabelText("Racha actual: —, No se puede confirmar")).toBeInTheDocument();
    expect(screen.getByText("Necesitas 5 partidos con rating. Tienes 3.")).toBeInTheDocument();
  });

  it("shows the deviation with its range and sample", async () => {
    const api = insightsApi(PERSONAL);
    api.routes[INSIGHTS] = json({
      ...insights,
      streaks: { status: "unavailable", reason: "incomplete_window" },
      consistency: measured,
    });
    renderApp("/player/statistics");
    await openTab("Rachas");

    expect(await screen.findByText("±0,62 puntos de rating")).toBeInTheDocument();
    expect(screen.getByLabelText("Mínimo y máximo: 6 – 9,4")).toBeInTheDocument();
    expect(screen.getByText(/no podemos confirmar rachas/)).toBeInTheDocument();
  });
});

describe("Player card", () => {
  it("shares the PNG of the design on screen from Android", async () => {
    Platform.OS = "android";
    insightsApi(PERSONAL);
    drawPreviewAsImage();
    const share = vi.spyOn(Sharing, "shareAsync");
    renderApp("/player/statistics");
    const user = await openTab("Tarjeta");

    await screen.findByRole("img", { name: /davos282/ });
    expect(cardPreview()).toHaveAccessibleName(/Valoración Futrob: 74\/99/);
    expect(screen.getByText(/No es una valoración de EA/)).toBeInTheDocument();
    expect(share).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Ver barras" }));
    expect(screen.getByRole("radio", { name: "Grafito", checked: true })).toBeInTheDocument();
    await user.click(screen.getByText("Lima"));
    expect(screen.getByText("Grafito")).toBeVisible();
    expect(screen.getByText("Oliva")).toBeVisible();
    expect(screen.getByRole("radio", { name: "Lima", checked: true })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Grafito", checked: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver radar" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Compartir tarjeta" }));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const [uri, options] = share.mock.calls[0]!;
    expect(uri).toMatch(/^file:.*\.png$/);
    expect(options).toEqual({ mimeType: "image/png" });
    const drawn = decodeURIComponent(escape(atob(writtenFiles.get(uri)!.content)));
    // The background is the first shape of the card.
    expect(/<rect[^>]*fill="([^"]+)"/.exec(drawn)?.[1]).toBe(theme.colors.primary);
    expect(drawn).toContain("8 partidos");
    expect(drawn).toContain("Disciplina");
    expect(drawn).not.toMatch(/davos@example\.com|actor-1|profile-1|account-1|club-cuervos/);
    expect(screen.queryByRole("button", { name: "Guardar PNG" })).toBeNull();
  });

  it("offers to save the PNG when Android cannot share files", async () => {
    Platform.OS = "android";
    insightsApi(PERSONAL);
    drawPreviewAsImage();
    vi.spyOn(Sharing, "isAvailableAsync").mockResolvedValue(false);
    renderApp("/player/statistics");
    const user = await openTab("Tarjeta");
    await user.click(await screen.findByRole("button", { name: "Compartir tarjeta" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("no permite compartir archivos");
    await user.click(screen.getByRole("button", { name: "Guardar PNG" }));
    expect(await screen.findByText("Tarjeta guardada en la carpeta elegida.")).toBeInTheDocument();
    expect([...writtenFiles.keys()]).toEqual(["content://chosen/futrob-player-card.png"]);
  });

  it("reports a failed share and lets the player try again", async () => {
    Platform.OS = "ios";
    insightsApi(PERSONAL);
    drawPreviewAsImage();
    vi.spyOn(Share, "share").mockRejectedValue(new Error("unavailable"));
    renderApp("/player/statistics");
    const user = await openTab("Tarjeta");
    await user.click(await screen.findByRole("button", { name: "Compartir tarjeta" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo compartir la tarjeta");
    expect(screen.getByRole("button", { name: "Compartir tarjeta" })).toBeEnabled();
  });

  it("keeps color choices available without offering radar when an attribute is missing", async () => {
    const api = insightsApi(PERSONAL);
    const { card } = cardResponse;
    api.routes[CARD] = json({
      ...cardResponse,
      card: {
        ...card,
        attributes: card.attributes.map((a) =>
          a.attribute === "pass" ? { ...a, score: null } : a,
        ),
        futrobRating: {
          status: "unavailable",
          missingAttributes: ["pass"],
          formula: card.futrobRating.formula,
        },
      },
    });
    renderApp("/player/statistics");
    const user = await openTab("Tarjeta");

    await user.click(await screen.findByRole("radio", { name: "Oliva" }));
    expect(screen.getByRole("radio", { name: "Oliva", checked: true })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ver (radar|barras)/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Compartir tarjeta" })).toBeEnabled();
  });

  it("does not offer an empty card", async () => {
    const api = insightsApi(PERSONAL);
    api.routes[CARD] = json({
      ...cardResponse,
      card: { ...cardResponse.card, matches: 0, period: null },
    });
    renderApp("/player/statistics");
    await openTab("Tarjeta");

    expect(await screen.findByText("Tu tarjeta necesita al menos un partido")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Compartir tarjeta" })).toBeNull();
  });
});

it("reads in English with the role's own advice", async () => {
  insightsApi(PERSONAL);
  switchLanguage();
  onTestFinished(switchLanguage);
  renderApp("/player/statistics");
  await openTab("Report");

  expect(
    await screen.findByText("Lay the ball off before turning until you reach 75%."),
  ).toBeInTheDocument();
  const user = await openTab("Card");
  await user.click(await screen.findByRole("button", { name: "Show bars" }));
  await user.click(screen.getByRole("button", { name: "Show radar" }));
  expect(screen.getByRole("button", { name: "Show bars" })).toBeEnabled();
  expect(await screen.findByRole("img", { name: /Futrob Rating: 74\/99/ })).toBeInTheDocument();
});
