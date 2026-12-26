// @vitest-environment jsdom

import type { ReactNode } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FutrobApiError } from "@futrob/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  GetMyPlayerCardResponse,
  GetMyPlayerInsightsResponse,
  GetMyTeammateComparisonResponse,
} from "@futrob/api-contracts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import {
  cardResponseFixture,
  FORMULA,
  insightsFixture,
  PARTIAL_SCOPE,
  teammateComparisonFixture,
} from "./player-insights.fixtures.ts";
import { PlayerInsightsPanel } from "./player-insights-panel.tsx";

const read = {
  insights: vi.fn<() => Promise<GetMyPlayerInsightsResponse>>(),
  teammate:
    vi.fn<(input: { readonly teammateId: string }) => Promise<GetMyTeammateComparisonResponse>>(),
  card: vi.fn<() => Promise<GetMyPlayerCardResponse>>(),
};
vi.mock("@/modules/statistics/presentation/statistics-browser-client.ts", () => ({
  statisticsBrowserClient: {
    getMyPlayerInsights: () => read.insights(),
    getMyTeammateComparison: (input: { readonly teammateId: string }) => read.teammate(input),
    getMyPlayerCard: () => read.card(),
  },
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params = {},
    search,
    children,
    ...props
  }: {
    readonly to: string;
    readonly params?: Record<string, string>;
    readonly search?: Record<string, string>;
    readonly children?: ReactNode;
  }) => (
    <a
      href={
        to.replace(/\$(\w+)/g, (_, name: string) => params[name] ?? "") +
        (search ? `?${new URLSearchParams(search)}` : "")
      }
      {...props}
    >
      {children}
    </a>
  ),
}));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  read.insights.mockResolvedValue(insightsFixture());
  read.teammate.mockResolvedValue(teammateComparisonFixture());
  read.card.mockResolvedValue(cardResponseFixture());
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const scope = {
  actorId: "actor-1",
  account: "account-1",
  externalClubId: "10754",
  from: "2026-08-01T00:00:00.000Z",
  to: "2026-09-01T00:00:00.000Z",
  hasPlayerPlusAccess: true,
  ready: true,
};

function renderPanel(locale: Locale = "es") {
  return render(
    <QueryTestProvider>
      <I18nProvider initialLocale={locale}>
        <PlayerInsightsPanel
          scope={scope}
          matchSearch={{ club: "10754", from: "2026-08-01", to: "2026-08-31" }}
        />
      </I18nProvider>
    </QueryTestProvider>,
  );
}

const refuse = (status: number, code: string) =>
  new FutrobApiError({ status, body: { code, messageKey: `errors.${code}` } });

async function openTab(name: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("tab", { name }));
  return user;
}

describe("PlayerInsightsPanel report", () => {
  it("backs each conclusion with a figure, its sample and advice for the role", async () => {
    renderPanel();
    const report = within(await screen.findByRole("region", { name: "Informe del periodo" }));
    expect(report.getByText("6–2–3")).toBeTruthy();
    expect(report.getByText(/1 partido no tiene resultado/)).toBeTruthy();
    expect(report.getByRole("link", { name: /Ver partido/ }).getAttribute("href")).toBe(
      "/player/matches/ea-clubs/ea-77?club=10754&from=2026-08-01&to=2026-08-31",
    );
    const improve = screen.getByRole("region", { name: "Oportunidades de mejora" });
    expect(improve.textContent).toMatch(/71\s%/);
    expect(improve.textContent).toContain("210 intentos en 12 partidos");
    expect(improve.textContent).toContain("De espaldas a portería");
    expect(screen.getByText("EA no envió este dato")).toBeTruthy();
  });

  it("does not present a missing score as a goalless draw", async () => {
    const base = insightsFixture();
    const best = base.report.bestMatch;
    if (!best) throw new Error("the fixture has a best match");
    read.insights.mockResolvedValue({
      ...base,
      report: {
        ...base.report,
        bestMatch: { ...best, outcome: "unknown", goalsFor: null, goalsAgainst: null },
      },
    });
    renderPanel();
    expect(await screen.findByText(/Marcador no disponible/)).toBeTruthy();
    expect(screen.queryByText(/0–0/)).toBeNull();
  });

  it("names every gap of a partial window", async () => {
    read.insights.mockResolvedValue(insightsFixture({ scope: PARTIAL_SCOPE }));
    renderPanel();
    expect(await screen.findByText(/cubre solo parte del periodo/)).toBeTruthy();
    expect(screen.getByText(/no entregó alguna de las modalidades/)).toBeTruthy();
    expect(screen.getByText("Faltan las plantillas de 2 partidos.")).toBeTruthy();
    expect(screen.getByText(/empiezan el 10 ago/)).toBeTruthy();
  });

  it("tells an empty period from an incomplete one", async () => {
    const base = insightsFixture();
    const report = { ...base.report, matches: 0 };
    read.insights.mockResolvedValue({ ...base, report });
    const view = renderPanel();
    expect(await screen.findByText(/No jugaste ningún partido en este periodo/)).toBeTruthy();
    view.unmount();
    read.insights.mockResolvedValue({ ...base, report, scope: PARTIAL_SCOPE });
    renderPanel();
    expect(await screen.findByText(/pero los datos de EA están incompletos/)).toBeTruthy();
  });

  it("retries after a failure", async () => {
    read.insights.mockRejectedValueOnce(refuse(503, "game_data.unavailable"));
    renderPanel();
    expect(await screen.findByText(/Tus estadísticas gratuitas siguen disponibles/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("region", { name: "Informe del periodo" })).toBeTruthy();
  });

  it("explains a refusal without leaving analysis on screen", async () => {
    read.insights.mockRejectedValue(refuse(402, "analytics.player_insights_not_in_plan"));
    const view = renderPanel();
    expect(await screen.findByText(/USD 3\/mes, sin prueba gratuita/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Comprobar de nuevo" })).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
    view.unmount();
    read.insights.mockRejectedValue(refuse(403, "analytics.player_club_forbidden"));
    renderPanel();
    expect(await screen.findByText("Este club ya no está en tu perfil")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Revisar datos de juego" }).getAttribute("href")).toBe(
      "/player/game-accounts",
    );
  });
});

describe("PlayerInsightsPanel teammates", () => {
  it("shows chemistry as an observed pattern against a baseline that includes shared matches", async () => {
    renderPanel();
    await openTab("Compañeros");
    expect(await screen.findByText("Tu mejor registro es junto a Lucho10")).toBeTruthy();
    expect(screen.getByText(/no una causa/)).toBeTruthy();
    expect(screen.getByText(/incluye los compartidos/)).toBeTruthy();
    expect(screen.getByText("+0,48 frente a tu media")).toBeTruthy();
  });

  it("compares with a teammate per metric sample and clears the choice", async () => {
    renderPanel();
    const user = await openTab("Compañeros");
    await user.click(await screen.findByRole("button", { name: "Comparar con Lucho10" }));
    expect(document.activeElement?.textContent).toBe("Comparación con un compañero");
    const metrics = within(await screen.findByRole("table", { name: "Métricas comparadas" }));
    expect(read.teammate).toHaveBeenCalledWith(expect.objectContaining({ teammateId: "mate-1" }));
    const row = (name: string) => metrics.getByRole("row", { name: new RegExp(name) }).textContent;
    expect(row("Tiros por partido")).toContain("6 de 9");
    expect(row("Conversión de tiros")).toContain("Sin intentos");
    expect(row("Éxito de entradas")).toContain("Sin datos");
    const attributes = within(screen.getByRole("table", { name: "Atributos comparados" }));
    expect(attributes.getByRole("row", { name: /Disciplina/ }).textContent).toContain("Sin datos");

    await user.click(screen.getByRole("button", { name: "Quitar" }));
    expect(screen.queryByRole("table", { name: "Métricas comparadas" })).toBeNull();
  });

  it("does not confirm an absence when the window has gaps", async () => {
    read.teammate.mockResolvedValue({ status: "teammate_not_found", scope: PARTIAL_SCOPE });
    renderPanel();
    const user = await openTab("Compañeros");
    await user.click(await screen.findByRole("button", { name: "Comparar con Lucho10" }));
    expect(await screen.findByText(/Puede faltar alguno/)).toBeTruthy();
    expect(screen.getByText("Faltan las plantillas de 2 partidos.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Elegir otro compañero" }));
    expect(screen.queryByText(/Puede faltar alguno/)).toBeNull();
  });
});

describe("PlayerInsightsPanel consistency", () => {
  it("separates a streak of zero, an open streak and one hidden by missing data", async () => {
    renderPanel();
    await openTab("Regularidad");
    const streaks = await screen.findByRole("region", { name: "Rachas recientes" });
    expect(streaks.textContent).toContain("No son récords históricos");
    expect(within(streaks).getByText("Al menos 4 partidos")).toBeTruthy();
    expect(within(streaks).getAllByText("Sin datos para saberlo")).toHaveLength(2);
    expect(screen.getByText("± 0,62 puntos")).toBeTruthy();
  });

  it("explains a short sample and an incomplete window", async () => {
    read.insights.mockResolvedValue(
      insightsFixture({
        streaks: { status: "unavailable", reason: "incomplete_window" },
        consistency: { status: "insufficient_sample", sampleCount: 3, required: 5 },
      }),
    );
    renderPanel();
    await openTab("Regularidad");
    expect(await screen.findByText(/no podemos afirmar ninguna racha/)).toBeTruthy();
    expect(screen.getByText(/Tienes 3 de los 5 ratings necesarios/)).toBeTruthy();
  });
});

describe("PlayerInsightsPanel card", () => {
  it("reads the card on demand, documents the rating and downloads the previewed canvas", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
      done(new Blob(["png"], { type: "image/png" })),
    );
    URL.createObjectURL = vi.fn(() => "blob:card");
    URL.revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    renderPanel();
    await screen.findByRole("region", { name: "Informe del periodo" });
    expect(read.card).not.toHaveBeenCalled();
    const user = await openTab("Tarjeta");
    expect(
      await screen.findByRole("img", { name: /davos282.*Valoración Futrob: 71/ }),
    ).toBeTruthy();
    expect(screen.getByText(/no de EA/).textContent).toContain("Ataque 40");
    await user.click(screen.getByRole("radio", { name: "Lima" }));
    expect(screen.getByRole("radio", { name: "Lima" }).getAttribute("aria-checked")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Descargar PNG" }));
    expect(await screen.findByText("Descargamos tu tarjeta en PNG.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Compartir" }));
    expect(await screen.findByText(/no puede compartir la imagen/)).toBeTruthy();
    expect(click).toHaveBeenCalledTimes(2);
  });

  it("reports an export failure and a rating without data", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(null));
    read.card.mockResolvedValue(
      cardResponseFixture({
        futrobRating: { status: "unavailable", missingAttributes: ["pass"], formula: FORMULA },
      }),
    );
    renderPanel("en");
    const user = await openTab("Card");
    expect(await screen.findByText(/No rating: EA sent no data for/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Download PNG" }));
    expect(await screen.findByText(/couldn’t create the image/)).toBeTruthy();
  });

  it("keeps the card available when only the analysis fails", async () => {
    read.insights.mockRejectedValue(refuse(503, "game_data.unavailable"));
    renderPanel();
    await openTab("Tarjeta");
    await waitFor(() => expect(screen.getByRole("button", { name: "Compartir" })).toBeTruthy());
  });
});
