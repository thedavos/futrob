import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { expect, userEvent, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { FutrobApiError } from "@futrob/sdk";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import crest from "@/modules/player-home/presentation/fixtures/cuervos.svg";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  configurePlayerInsightsStory,
  type PlayerInsightsStoryState,
} from "../player-matches-story-client.ts";
import { PlayerInsightsPanel } from "./player-insights-panel.tsx";
import {
  cardFixture,
  cardResponseFixture,
  FORMULA,
  insightsFixture,
  PARTIAL_SCOPE,
  teammateComparisonFixture,
} from "./player-insights.fixtures.ts";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    padding: "1rem",
    containerType: "inline-size",
  },
});

const ready: PlayerInsightsStoryState = {
  insights: insightsFixture(),
  teammate: teammateComparisonFixture(),
  card: cardResponseFixture({ club: { ...cardFixture().club, crestUrl: crest } }),
};
const everywhere = (answer: "pending" | "error" | FutrobApiError): PlayerInsightsStoryState => ({
  insights: answer,
  teammate: answer,
  card: answer,
});
const refused = (status: number, code: string) =>
  everywhere(new FutrobApiError({ status, body: { code, messageKey: `errors.${code}` } }));

const full = insightsFixture();
const empty = insightsFixture({
  report: { ...full.report, matches: 0, bestMatch: null, recommendation: null },
});
const insufficient = insightsFixture({
  findings: {
    role: "attack",
    strengths: [],
    opportunities: [],
    withheld: full.findings.withheld,
  },
  report: { ...full.report, matches: 3, recommendation: null },
  chemistry: {
    ...full.chemistry,
    teammates: full.chemistry.teammates.slice(2),
    bestPair: { status: "insufficient_sample", requiredSharedMatches: 5, mostSharedMatches: 3 },
  },
  consistency: {
    status: "insufficient_sample",
    sampleCount: 3,
    required: 5,
  },
});

const STATES = {
  ready,
  partial: { ...ready, insights: insightsFixture({ scope: PARTIAL_SCOPE }) },
  empty: { ...ready, insights: empty },
  emptyPartial: { ...ready, insights: { ...empty, scope: PARTIAL_SCOPE } },
  insufficient: { ...ready, insights: insufficient },
  notInPlan: refused(402, "analytics.player_insights_not_in_plan"),
  forbidden: refused(403, "analytics.player_club_forbidden"),
  error: everywhere("error"),
  loading: everywhere("pending"),
  teammateNotFound: {
    ...ready,
    teammate: { status: "teammate_not_found", scope: PARTIAL_SCOPE },
  },
  ratingUnavailable: {
    ...ready,
    card: cardResponseFixture({
      attributes: cardFixture().attributes.map((item) =>
        item.attribute === "pass" ? { ...item, score: null } : item,
      ),
      futrobRating: {
        status: "unavailable",
        missingAttributes: ["pass"],
        formula: FORMULA,
      },
    }),
  },
} satisfies Record<string, PlayerInsightsStoryState>;

type StoryArgs = { readonly state: keyof typeof STATES; readonly locale: "es" | "en" };

function Shell({ state, locale }: StoryArgs) {
  const { client, router } = useMemo(() => {
    configurePlayerInsightsStory(STATES[state]);
    const root = createRootRoute({ component: Outlet });
    const stub = (path: string) =>
      createRoute({ getParentRoute: () => root, path, component: () => null });
    const page = createRoute({
      getParentRoute: () => root,
      path: "/player/statistics",
      component: () => (
        <PlayerInsightsPanel
          scope={{
            actorId: "actor-1",
            account: "account-1",
            externalClubId: "10754",
            from: "2026-08-01T00:00:00.000Z",
            to: "2026-09-01T00:00:00.000Z",
            hasPlayerPlusAccess: true,
            ready: true,
          }}
          matchSearch={{ club: "10754", from: "2026-08-01", to: "2026-08-31" }}
        />
      ),
    });
    return {
      client: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
      router: createRouter({
        routeTree: root.addChildren([
          page,
          stub("/player/matches"),
          stub("/player/matches/$providerKey/$externalMatchId"),
          stub("/player/game-accounts"),
        ]),
        history: createMemoryHistory({ initialEntries: ["/player/statistics"] }),
      }),
    };
  }, [state]);
  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
        <div {...applyStyles(styles.frame)}>
          <RouterProvider router={router} />
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Player/Statistics/Player Plus",
  parameters: { layout: "fullscreen" },
  args: { state: "ready", locale: "es" },
  argTypes: {
    state: { control: "select", options: Object.keys(STATES) },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => <Shell key={`${args.state}-${args.locale}`} {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

async function openTab(canvasElement: HTMLElement, name: string) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole("tab", { name }));
  return canvas;
}

export const Report: Story = {};
export const Partial: Story = { args: { state: "partial" } };
export const Empty: Story = { args: { state: "empty" } };
export const EmptyPartial: Story = { args: { state: "emptyPartial" } };
export const Insufficient: Story = { args: { state: "insufficient" } };
export const NotInPlan: Story = {
  args: { state: "notInPlan" },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/sin prueba gratuita/)).toBeVisible();
  },
};
export const Forbidden: Story = { args: { state: "forbidden" } };
export const ErrorState: Story = { name: "Error", args: { state: "error" } };
export const Loading: Story = { args: { state: "loading" } };

async function chooseTeammate(canvasElement: HTMLElement) {
  const canvas = await openTab(canvasElement, "Compañeros");
  const [compare] = await canvas.findAllByRole("button", { name: /Comparar.*Lucho10/ });
  if (compare) await userEvent.click(compare);
  return canvas;
}
export const Teammates: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await chooseTeammate(canvasElement);
    await expect((await canvas.findAllByRole("table")).length).toBeGreaterThan(1);
  },
};
export const TeammateNotFound: Story = {
  args: { state: "teammateNotFound" },
  play: async ({ canvasElement }) => {
    await chooseTeammate(canvasElement);
  },
};
export const Consistency: Story = {
  play: async ({ canvasElement }) => {
    await openTab(canvasElement, "Regularidad");
  },
};
export const Card: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await openTab(canvasElement, "Tarjeta");
    await expect(await canvas.findByRole("img", { name: /davos282/ })).toBeVisible();
    await expect(canvas.getByRole("button", { name: /Descargar/ })).toBeEnabled();
  },
};
export const CardLimeBars: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await openTab(canvasElement, "Tarjeta");
    await userEvent.click(await canvas.findByRole("radio", { name: "Lima" }));
    await userEvent.click(canvas.getByRole("radio", { name: "Barras" }));
  },
};
export const CardWithoutRating: Story = {
  args: { state: "ratingUnavailable" },
  play: async ({ canvasElement }) => {
    await openTab(canvasElement, "Tarjeta");
  },
};
export const English: Story = { args: { locale: "en" } };
export const Mobile: Story = { globals: { viewport: { value: "mobile1" } } };
