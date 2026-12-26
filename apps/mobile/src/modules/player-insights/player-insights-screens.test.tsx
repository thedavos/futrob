import { AppState, Share, type AppStateStatus } from "react-native";
import type { QueryClient } from "@tanstack/react-query";
import { act, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as SecureStore from "expo-secure-store";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { clearSession, getSessionGeneration, saveSession } from "@/modules/identity/session-store";
import { rememberPersonalClub } from "@/modules/navigation/personal-club";
import { gameProfile, lastMatch, profile } from "@/modules/player-home/player-home.fixtures";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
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

beforeEach(async () => {
  await saveSession({
    token: "session-token",
    user: { id: "actor-1", name: "Davos", email: "davos@example.com" },
  });
});

afterEach(async () => {
  cleanupApp();
  vi.restoreAllMocks();
  await clearSession();
  await SecureStore.deleteItemAsync("futrob.mobile.language");
  vi.unstubAllGlobals();
});

describe("Player Plus access", () => {
  it("shows a free player their statistics with no trace of the plan or a purchase", async () => {
    const api = insightsApi(FREE);
    renderApp("/player/statistics");

    expect(await screen.findByLabelText("MVP: 1")).toBeInTheDocument();
    await waitFor(() =>
      expect(api.requests.some(({ path }) => path === "/players/me/plan")).toBe(true),
    );
    expect(document.body).not.toHaveTextContent(
      /Player Plus|USD|precio|suscri|comprar|contratar|obtener|mejorar? (de )?plan/i,
    );
    expect(api.requests.some(({ path }) => path.startsWith(INSIGHTS))).toBe(false);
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
    expect(await screen.findByText(/Últimos 10 partidos/)).toBeInTheDocument();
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
});

describe("Form comparison", () => {
  it("reads each change with its sign and unit, and keeps unknown positions apart", async () => {
    insightsApi(PERSONAL);
    renderApp("/player/statistics");

    expect(
      await screen.findByLabelText("Rating promedio: antes 7, ahora 7,4, cambio +0,4"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Goles por partido: antes 1, ahora 0,8, cambio −0,2"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Precisión de pase: antes 70 %, ahora 80 %, cambio +10 p. p."),
    ).toBeInTheDocument();
    expect(screen.getByText("Sin posición")).toBeInTheDocument();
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

    expect(await screen.findByText("No jugaste en este periodo")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver todos los recientes" }));
    expect(await screen.findByLabelText("MVP: 1")).toBeInTheDocument();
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
      screen.getByText("Descarga de cara antes de girarte hasta llegar al 75 %."),
    ).toBeInTheDocument();
    expect(screen.getByText("EA no envió este dato")).toBeInTheDocument();
    // Assists were reported in 6 of the 8 matches.
    expect(screen.getByLabelText("Asistencias: 3, 6 de 8 partidos")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^vs MADERAS FC, Rating 9,4 · 6–0/ }));
    expect(currentLocation()?.pathname).toBe("/player/matches/ea-clubs/ea-1");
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
  it("tells a known zero from an unknown streak and explains a short sample", async () => {
    insightsApi(PERSONAL);
    renderApp("/player/statistics");
    await openTab("Rachas");

    expect(await screen.findByText(/Récords de los partidos recientes/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mejor: 3, Al menos 3 partidos · /)).toBeInTheDocument();
    expect(screen.getByLabelText("Actual: 0, Sin racha")).toBeInTheDocument();
    expect(screen.getByLabelText("Actual: —, No se puede confirmar")).toBeInTheDocument();
    expect(screen.getByText("Necesitas 5 partidos con rating. Tienes 3.")).toBeInTheDocument();
  });

  it("shows the deviation with its range and sample", async () => {
    const api = insightsApi(PERSONAL);
    api.routes[INSIGHTS] = json({
      ...insights,
      streaks: { status: "unavailable", reason: "incomplete_window" },
      consistency: {
        status: "ready",
        formula: "population_standard_deviation",
        deviation: 0.62,
        mean: 7.2,
        lowest: 6,
        highest: 9.4,
        sampleCount: 8,
        required: 5,
      },
    });
    renderApp("/player/statistics");
    await openTab("Rachas");

    expect(await screen.findByText("±0,62 puntos de rating")).toBeInTheDocument();
    expect(screen.getByLabelText("Mínimo y máximo: 6 – 9,4")).toBeInTheDocument();
    expect(screen.getByText(/no podemos confirmar rachas/)).toBeInTheDocument();
  });
});

describe("Player card", () => {
  it("previews the card, changes its design and shares only its public data", async () => {
    insightsApi(PERSONAL);
    const share = vi.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" });
    renderApp("/player/statistics");
    const user = await openTab("Tarjeta");

    const preview = await screen.findByRole("img", { name: /davos282/ });
    expect(preview).toHaveAccessibleName(/Valoración Futrob: 74\/99/);
    expect(screen.getByText(/No es una valoración de EA/)).toBeInTheDocument();
    expect(share).not.toHaveBeenCalled();

    await user.click(screen.getByRole("tab", { name: "Lima" }));
    expect(screen.getByRole("tab", { name: "Lima" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "Compartir tarjeta" }));

    expect(share).toHaveBeenCalledTimes(1);
    const message = JSON.stringify(share.mock.calls[0]);
    expect(message).toContain("8 partidos");
    expect(message).not.toMatch(/davos@example\.com|actor-1|profile-1|account-1|club-cuervos/);
  });

  it("reports a failed share and lets the player try again", async () => {
    insightsApi(PERSONAL);
    vi.spyOn(Share, "share").mockRejectedValue(new Error("unavailable"));
    renderApp("/player/statistics");
    const user = await openTab("Tarjeta");
    await user.click(await screen.findByRole("button", { name: "Compartir tarjeta" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo compartir la tarjeta");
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
  await openTab("Card");
  expect(await screen.findByRole("img", { name: /Futrob Rating: 74\/99/ })).toBeInTheDocument();
});
