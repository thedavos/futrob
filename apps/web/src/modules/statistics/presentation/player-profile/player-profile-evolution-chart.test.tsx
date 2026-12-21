// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { PlayerProfileEvolutionChart } from "./player-profile-evolution-chart.tsx";
import {
  gameProfileEmptyEvolutionFixture,
  gameProfileReadyFixture,
  gameProfileUnavailableRatingFixture,
} from "./player-statistics-page.fixtures.ts";

const esNumber = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
describe("PlayerProfileEvolutionChart", () => {
  afterEach(() => {
    cleanup();
  });
  it("synchronizes the most recent five matches with the chronological chart and keyboard selection", async () => {
    const user = userEvent.setup();
    const sample = gameProfileReadyFixture();
    renderChart({
      ...sample,
      evolution: [
        { occurredAt: "2026-07-15T22:10:00.000Z", rating: 0, outcome: "draw" },
        ...sample.evolution,
      ],
    });
    const chart = within(screen.getByRole("list", { name: "Rating por partido" }));
    const recent = within(screen.getByRole("list", { name: "Últimos 5 partidos" }));
    expect(recent.getAllByRole("button")).toHaveLength(5);
    expect(recent.getAllByRole("button")[0]?.getAttribute("aria-label")).toContain("7,2");
    expect(chart.getByRole("button", { pressed: true }).textContent).toContain("7,2");
    await user.click(recent.getByRole("button", { name: /Victoria.*7,8/ }));
    expect(chart.getByRole("button", { pressed: true }).textContent).toContain("7,8");
    await user.click(chart.getByRole("button", { name: /Empate.*Sin datos/ }));
    expect(recent.getByRole("button", { pressed: true }).textContent).toContain("Sin datos");
    expect(screen.getByRole("status").textContent).toContain("Empate");
    await user.keyboard("{Home}");
    expect(chart.getByRole("button", { name: /Empate.*Rating 0/, pressed: true })).toBe(
      document.activeElement,
    );
    expect(recent.queryByRole("button", { pressed: true })).toBeNull();
    await user.keyboard("{ArrowRight}");
    expect(recent.getByRole("button", { pressed: true }).textContent).toContain("6,4");
    await user.keyboard("{End}");
    expect(recent.getByRole("button", { pressed: true }).textContent).toContain("7,2");
  });
  it("steps through dated results without skipping a missing rating and stops at each end", async () => {
    const user = userEvent.setup();
    renderChart(gameProfileReadyFixture());
    const previous = screen.getByRole("button", { name: "Partido anterior" });
    const next = screen.getByRole("button", { name: "Partido siguiente" });
    expect(screen.getByText("Media")).toBeTruthy();
    expect(next.hasAttribute("disabled")).toBe(true);
    await user.click(previous);
    expect(screen.getByRole("status").textContent).toContain("7,8");
    await user.click(previous);
    expect(screen.getByRole("status").textContent).toContain("Sin datos");
    await user.click(previous);
    await user.click(previous);
    expect(previous.hasAttribute("disabled")).toBe(true);
    await user.click(next);
    expect(screen.getByRole("status").textContent).toContain("7,1");
  });

  it("omits the reference for incomplete period ratings", () => {
    const sample = gameProfileReadyFixture();
    renderChart({
      ...sample,
      summary: { ...sample.summary, partial: { ...sample.summary.partial, rating: true } },
    });
    expect(screen.queryByText("Media")).toBeNull();
  });

  it("shows the empty copy when there are no evolution points", () => {
    renderChart(gameProfileEmptyEvolutionFixture());

    expect(screen.getByText("Aún no hay partidos para trazar tu rating.")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("shows the unavailable copy when every rating is missing", () => {
    renderChart(gameProfileUnavailableRatingFixture());

    expect(screen.getByText("Estos partidos no incluyen rating.")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Últimos 5 partidos" })).toBeTruthy();
  });
});

function renderChart(profile: ReturnType<typeof gameProfileReadyFixture>) {
  return render(
    <I18nProvider initialLocale="es">
      <PlayerProfileEvolutionChart
        dateFormat={new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "numeric" })}
        numberFormat={esNumber}
        profile={profile}
        t={createTranslator("es")}
      />
    </I18nProvider>,
  );
}
