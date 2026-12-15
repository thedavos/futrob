import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { recentProviderMatchFixture } from "./player-matches-page.fixtures.ts";
import { RecordLoading, ViewRecord } from "./player-match-record.tsx";
import { summarizeMatchRecord } from "./player-match-view.ts";

const styles = stylex.create({
  frame: {
    maxWidth: "64rem",
    backgroundColor: colors.background,
    padding: "1.5rem",
  },
  narrow: {
    maxWidth: "22.5rem",
    backgroundColor: colors.background,
    padding: "1rem",
  },
});

function numberFormatFor(locale: Locale) {
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "es-ES", { maximumFractionDigits: 2 });
}

function listedMatch(
  id: string,
  day: number,
  homeGoals: number,
  awayGoals: number,
  rating: number | null,
  scored: number | null,
  assists: number | null,
): PlayerRecentProviderMatchDto {
  return recentProviderMatchFixture({
    id,
    externalMatchId: id,
    occurredAt: new Date(2026, 7, day, 18, 0).toISOString(),
    home: { externalClubId: "10754", name: "Fera Enjaulada", goals: homeGoals, imageUrl: null },
    away: { externalClubId: "99", name: "Night Owls", goals: awayGoals, imageUrl: null },
    appearance: { rating, goals: scored, assists },
  });
}

const SAMPLE_MATCHES = [
  listedMatch("sample-w", 10, 2, 0, 8.4, 1, 1),
  listedMatch("sample-d", 12, 1, 1, 7.1, 0, 1),
  listedMatch("sample-l", 14, 0, 2, 6.8, 0, 0),
];

const ZERO_MATCHES = [
  listedMatch("zero-1", 10, 0, 0, 7.0, 0, 0),
  listedMatch("zero-2", 12, 0, 1, 6.5, 0, 0),
];

const TREND_MATCHES = [
  listedMatch("old-1", 1, 2, 0, 7, 1, 1),
  listedMatch("old-2", 2, 1, 1, 7, 0, 1),
  ...Array.from({ length: 5 }, (_, index) =>
    listedMatch(`recent-${index}`, index + 8, 2, 0, 8.2, 1, 1),
  ),
];

const MISSING_METRICS_MATCHES = [
  listedMatch("missing-1", 10, 1, 0, null, null, null),
  recentProviderMatchFixture({
    id: "not-played-1",
    externalMatchId: "not-played-1",
    kind: "not_played",
    home: { externalClubId: "10754", name: "Fera Enjaulada", goals: 2, imageUrl: null },
    away: { externalClubId: "99", name: "Night Owls", goals: 1, imageUrl: null },
  }),
];

type StoryArgs = {
  readonly locale: Locale;
  readonly narrow: boolean;
};

const meta = {
  title: "Product/Player/Matches/Record",
  parameters: { layout: "padded" },
  args: {
    locale: "es",
    narrow: false,
  },
  argTypes: {
    locale: {
      control: "inline-radio",
      options: ["es", "en"],
    },
    narrow: {
      control: "boolean",
    },
  },
  render: (args) => {
    const matches = SAMPLE_MATCHES;
    return (
      <I18nProvider initialLocale={args.locale} persistLocale={async () => undefined}>
        <div {...applyProps(undefined, undefined, args.narrow ? styles.narrow : styles.frame)}>
          <ViewRecord
            matches={matches}
            numberFormat={numberFormatFor(args.locale)}
            record={summarizeMatchRecord(matches)}
          />
        </div>
      </I18nProvider>
    );
  },
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("region", { name: "Resumen de esta vista" })).toBeVisible();
    await expect(canvas.getByText("V–E–D")).toBeVisible();
    await expect(canvas.getByText("1–1–1")).toBeVisible();
    await expect(canvas.getByText(/33\s*% victorias · 3 partidos/)).toBeVisible();
    await expect(canvas.getByText("Rating promedio")).toBeVisible();
    await expect(canvas.getByText("7,43")).toBeVisible();
    await expect(canvas.getByText("En 3 partidos jugados")).toBeVisible();
    await expect(canvas.getByText("Goles")).toBeVisible();
    await expect(canvas.getByText("0,33/partido · 33% del club")).toBeVisible();
    await expect(canvas.getByText("Asistencias")).toBeVisible();
    await expect(canvas.getByText("0,67/partido · 3 G+A")).toBeVisible();
  },
};

export const English: Story = {
  name: "English",
  args: { locale: "en" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("region", { name: "Summary of this view" })).toBeVisible();
    await expect(canvas.getByText("W–D–L")).toBeVisible();
    await expect(canvas.getByText("33% wins · 3 matches")).toBeVisible();
    await expect(canvas.getByText("Average rating")).toBeVisible();
    await expect(canvas.getByText("Across 3 played matches")).toBeVisible();
  },
};

export const WithRatingTrend: Story = {
  name: "Rating trend",
  render: (args) => (
    <I18nProvider initialLocale={args.locale} persistLocale={async () => undefined}>
      <div {...applyProps(undefined, undefined, styles.frame)}>
        <ViewRecord
          matches={TREND_MATCHES}
          numberFormat={numberFormatFor(args.locale)}
          record={summarizeMatchRecord(TREND_MATCHES)}
        />
      </div>
    </I18nProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("+1,2 vs últimos 5")).toBeVisible();
  },
};

export const RealZeros: Story = {
  name: "Real zeros",
  render: (args) => (
    <I18nProvider initialLocale={args.locale} persistLocale={async () => undefined}>
      <div {...applyProps(undefined, undefined, styles.frame)}>
        <ViewRecord
          matches={ZERO_MATCHES}
          numberFormat={numberFormatFor(args.locale)}
          record={summarizeMatchRecord(ZERO_MATCHES)}
        />
      </div>
    </I18nProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("0–1–1")).toBeVisible();
    await expect(canvas.getByText("0", { selector: "[data-metric='record-goals']" })).toBeVisible();
    await expect(
      canvas.getByText("0", { selector: "[data-metric='record-assists']" }),
    ).toBeVisible();
    await expect(canvas.queryByText("Sin datos")).toBeNull();
  },
};

export const MissingMetrics: Story = {
  name: "Missing metrics",
  render: (args) => (
    <I18nProvider initialLocale={args.locale} persistLocale={async () => undefined}>
      <div {...applyProps(undefined, undefined, styles.frame)}>
        <ViewRecord
          matches={MISSING_METRICS_MATCHES}
          numberFormat={numberFormatFor(args.locale)}
          record={summarizeMatchRecord(MISSING_METRICS_MATCHES)}
        />
      </div>
    </I18nProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("2–0–0")).toBeVisible();
    await expect(canvas.getAllByText("Sin datos")).toHaveLength(3);
  },
};

export const Narrow360px: Story = {
  name: "Narrow 360px",
  args: { narrow: true },
};

export const Loading: Story = {
  name: "Loading",
  render: (args) => (
    <I18nProvider initialLocale={args.locale} persistLocale={async () => undefined}>
      <div {...applyProps(undefined, undefined, args.narrow ? styles.narrow : styles.frame)}>
        <RecordLoading />
      </div>
    </I18nProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole("status", { name: "Cargando el resumen de partidos…" });
    await expect(status).toBeVisible();
    await expect(status).toHaveAttribute("data-profile-kpi-skeleton", "4");
  },
};
