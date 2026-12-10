import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, userEvent, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import type { ListCompetitionDisputesResponse } from "@futrob/api-contracts";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  competitionDisputesSearchSchema,
  disputeFiltersFromSearch,
  disputeSearchFromFilters,
} from "./competition-disputes-filters.ts";
import {
  CompetitionDisputesPageView,
  type CompetitionDisputesState,
} from "./competition-disputes-page.tsx";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "2.5rem" },
    paddingBlock: "1.5rem",
  },
  narrow: {
    width: 360,
    paddingInline: "1rem",
  },
});

const queue: ListCompetitionDisputesResponse = {
  competition: { id: "competition-1", name: "Liga Apertura", timeZone: "America/Lima" },
  disputes: [
    {
      encounterId: "encounter-1",
      status: "disputed",
      home: { teamId: "team-1", name: "Cuervos FC" },
      away: { teamId: "team-2", name: "Maderas FC" },
      scheduledStartAt: "2026-10-12T01:00:00.000Z",
      since: "2026-10-12T18:00:00.000Z",
      dispute: {
        id: "dispute-1",
        status: "open",
        openedByTeamId: "team-2",
        openedAt: "2026-10-12T18:00:00.000Z",
        reviewStartedAt: null,
      },
    },
    {
      encounterId: "encounter-2",
      status: "organizer_review",
      home: { teamId: "team-3", name: "Club Atlético Halcones del Pacífico" },
      away: { teamId: "team-1", name: null },
      scheduledStartAt: "2026-10-19T01:00:00.000Z",
      since: "2026-10-19T12:00:00.000Z",
      dispute: null,
    },
  ],
};

type Scenario = "ready" | "empty" | "loading" | "notFound" | "error";

const STATES: Record<Scenario, CompetitionDisputesState> = {
  ready: { kind: "ready", data: queue },
  empty: { kind: "ready", data: { ...queue, disputes: [] } },
  loading: { kind: "loading" },
  notFound: { kind: "not_found" },
  error: { kind: "error", retry: () => undefined },
};

type StoryArgs = {
  readonly scenario: Scenario;
  readonly locale: Locale;
  readonly narrow?: boolean;
  /** Query string the queue opens with, as a shared link would carry it. */
  readonly search?: string;
};

function ListStory({ locale, narrow = false, scenario, search = "" }: StoryArgs) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const listRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/disputes",
      validateSearch: competitionDisputesSearchSchema,
      component: function DisputesStoryPage() {
        const query = listRoute.useSearch();
        const navigate = listRoute.useNavigate();
        return (
          <CompetitionDisputesPageView
            competitionId="competition-1"
            filters={disputeFiltersFromSearch(query)}
            onFiltersChange={(next) => {
              void navigate({ replace: true, search: disputeSearchFromFilters(next) });
            }}
            organizationId="org-1"
            state={STATES[scenario]}
          />
        );
      },
    });
    const encounterRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
      component: () => <p>Enfrentamiento</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([listRoute, encounterRoute]),
      history: createMemoryHistory({
        initialEntries: [`/orgs/org-1/competitions/competition-1/disputes${search}`],
      }),
    });
  }, [scenario, search]);
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <div {...applyProps(undefined, undefined, styles.frame, narrow && styles.narrow)}>
        <RouterProvider router={router} />
      </div>
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Competition/Disputes",
  parameters: { layout: "fullscreen" },
  args: { scenario: "ready", locale: "es" },
  argTypes: {
    scenario: {
      control: "select",
      options: ["ready", "empty", "loading", "notFound", "error"] satisfies Scenario[],
    },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => (
    <ListStory key={`${args.scenario}-${args.locale}-${args.search ?? ""}`} {...args} />
  ),
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

/** A real 360 px viewport, so the card gets phone padding rather than a narrowed frame. */
const phone360 = {
  globals: { viewport: { value: "phone360" } },
  parameters: {
    viewport: {
      options: { phone360: { name: "Phone 360", styles: { width: "360px", height: "800px" } } },
    },
  },
} as const;

/** True when every child of `row` sits on the same line. */
function sharesOneLine(row: Element): boolean {
  const tops = Array.from(row.children, (child) => child.getBoundingClientRect().top);
  const centers = Array.from(row.children, (child) => {
    const rect = child.getBoundingClientRect();
    return rect.top + rect.height / 2;
  });
  return tops.length > 1 && centers.every((center) => Math.abs(center - centers[0]!) < 2);
}

export const Ready: Story = {
  name: "Con disputas",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByRole("link", {
      name: "Revisar la disputa de Cuervos FC vs Maderas FC",
    });
    await expect(within(row).getByText("En disputa")).toBeVisible();
    await expect(canvas.getByText("Horarios en America/Lima")).toBeVisible();
    await expect(row.getAttribute("href")).toBe(
      "/orgs/org-1/competitions/competition-1/encounters/encounter-1#encounter-review",
    );
  },
};

export const ReadyEnglishNarrow: Story = {
  name: "Con disputas · EN 360",
  args: { locale: "en", narrow: true },
  parameters: { a11y: { test: "error" } },
};

export const ReadyPhone: Story = {
  name: "Con disputas · 360",
  ...phone360,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByRole("link", {
      name: "Revisar la disputa de Cuervos FC vs Maderas FC",
    });
    await expect(sharesOneLine(row.firstElementChild!)).toBe(true);
  },
};

export const Empty: Story = { name: "Sin disputas", args: { scenario: "empty" } };

/** Filters live in the URL: the chip mirrors `?status=…` and removing it widens the queue. */
export const Filtered: Story = {
  name: "Filtrado por estado",
  args: { search: "?status=disputed" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = await canvas.findByRole("button", { name: "Quitar filtro Estado: En disputa" });
    await expect(
      canvas.queryByRole("link", { name: /Club Atlético Halcones del Pacífico/ }),
    ).toBeNull();
    await userEvent.click(chip);
    await expect(
      await canvas.findByRole("link", { name: /Club Atlético Halcones del Pacífico/ }),
    ).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Limpiar filtros" })).toBeNull();
  },
};

export const FilteredEmpty: Story = {
  name: "Filtrado sin resultados",
  args: { search: "?status=organizer_review&team=team-2" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Sin disputas con estos filtros" }),
    ).toBeVisible();
  },
};

export const FilteredPhone: Story = {
  name: "Filtrado · 360",
  args: { search: "?status=disputed&team=team-1" },
  ...phone360,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = await canvas.findByRole("button", { name: /Quitar filtro Equipo/ });
    await expect(chip.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  },
};

export const Loading: Story = {
  name: "Cargando",
  args: { scenario: "loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole("status", { name: "Cargando disputas" });
    await expect(status.closest("[aria-busy='true']")).not.toBeNull();
    await expect(canvas.getByRole("heading", { name: "Disputas" })).toBeVisible();
    await expect(canvas.queryByRole("link")).toBeNull();
    await expect(canvasElement.querySelectorAll("[data-slot='skeleton']").length).toBe(13);
    await userEvent.tab();
    await expect(document.activeElement?.getAttribute("data-slot")).not.toBe("skeleton");
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando · 360",
  args: { scenario: "loading" },
  ...phone360,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const header = canvasElement.querySelector("[data-slot='dispute-skeleton-status']");
    await expect(header).not.toBeNull();
    await expect(sharesOneLine(header!)).toBe(true);
    await expect(canvas.getByRole("status", { name: "Cargando disputas" })).toBeTruthy();
    await expect(canvas.getByRole("heading", { name: "Disputas" })).toBeVisible();
    await expect(canvas.queryByRole("link")).toBeNull();
  },
};

export const NotFound: Story = { name: "No disponible", args: { scenario: "notFound" } };

export const LoadError: Story = { name: "Error", args: { scenario: "error" } };
