import { useMemo, type ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, within } from "storybook/test";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  portalRefFixture,
  publicCompetitionFixture,
  publicOrganizationFixture,
  publicStandingsFixture,
  publicTeamFixture,
} from "./public-portal.fixtures.ts";
import { PublicPortalLayout } from "./public-portal-layout.tsx";
import { portalTeamPath } from "./public-portal-model.ts";
import {
  PortalOrganizationError,
  PortalOrganizationLoading,
  PortalOrganizationNotFound,
  PortalOrganizationView,
} from "./public-portal-organization.tsx";
import { PortalTeamLoading } from "./public-portal-skeleton.tsx";
import { PortalStandingsView } from "./public-portal-standings.tsx";
import { PortalTeamNotFound, PortalTeamView } from "./public-portal-team.tsx";

type Scenario =
  | "organization"
  | "organizationDirectory"
  | "organizationEmpty"
  | "organizationLoading"
  | "organizationError"
  | "organizationNotFound"
  | "team"
  | "teamEmpty"
  | "teamLoading"
  | "teamNotFound"
  | "standingsDeducted";

const SCENARIOS = [
  "organization",
  "organizationDirectory",
  "organizationEmpty",
  "organizationLoading",
  "organizationError",
  "organizationNotFound",
  "team",
  "teamEmpty",
  "teamLoading",
  "teamNotFound",
  "standingsDeducted",
] as const satisfies readonly Scenario[];

/** Storybook has no media route, so uploaded covers fall back to their preset illustration. */
const STORY_ORGANIZATION = {
  ...publicOrganizationFixture,
  competitions: publicOrganizationFixture.competitions.map((competition) => ({
    ...competition,
    coverImageUrl: null,
  })),
};

const DEDUCTED_STANDINGS = {
  ...publicStandingsFixture,
  rows: publicStandingsFixture.rows.map((row) =>
    row.teamName === publicTeamFixture.name
      ? { ...row, points: 0, pointsDeducted: 3, teamRef: publicTeamFixture.ref }
      : { ...row, teamRef: "AtlNorte01" },
  ),
};

function organizationPage(scenario: Scenario): ReactNode {
  switch (scenario) {
    case "organization":
      return <PortalOrganizationView {...STORY_ORGANIZATION} />;
    case "organizationDirectory":
      return (
        <PortalOrganizationView
          {...STORY_ORGANIZATION}
          competitions={[
            ...STORY_ORGANIZATION.competitions,
            ...STORY_ORGANIZATION.competitions.map((competition, index) => ({
              ...competition,
              competitionKey: `cmp_extra_${index}`,
              name:
                index === 0 ? "Copa Unión" : "Torneo de preparación de clubes de la región norte",
              status: "paused" as const,
              coverPreset: "groups" as const,
              endsOn: null,
            })),
          ]}
        />
      );
    case "organizationEmpty":
      return <PortalOrganizationView {...STORY_ORGANIZATION} competitions={[]} />;
    case "organizationLoading":
      return <PortalOrganizationLoading />;
    case "organizationError":
      return <PortalOrganizationError onRetry={() => undefined} />;
    case "organizationNotFound":
      return <PortalOrganizationNotFound />;
    default:
      return null;
  }
}

function portalBody(scenario: Scenario): ReactNode {
  switch (scenario) {
    case "team":
      return (
        <PortalTeamView
          portalRef={portalRefFixture}
          team={{ ...publicTeamFixture, crestUrl: null }}
          timeZone="America/Lima"
        />
      );
    case "teamEmpty":
      return (
        <PortalTeamView
          portalRef={portalRefFixture}
          team={{ ...publicTeamFixture, crestUrl: null, roster: [], results: [], standings: [] }}
          timeZone="America/Lima"
        />
      );
    case "teamLoading":
      return <PortalTeamLoading />;
    case "teamNotFound":
      return <PortalTeamNotFound portalRef={portalRefFixture} />;
    case "standingsDeducted":
      return <PortalStandingsView portalRef={portalRefFixture} standings={DEDUCTED_STANDINGS} />;
    default:
      return null;
  }
}

function PageStory({ locale, scenario }: { readonly locale: Locale; readonly scenario: Scenario }) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const home = createRoute({
      getParentRoute: () => rootRoute,
      path: "/",
      component: () => <p>Futrob</p>,
    });
    const organization = createRoute({
      getParentRoute: () => rootRoute,
      path: "/$organizationSlug",
      component: () => organizationPage(scenario),
    });
    const portal = createRoute({
      getParentRoute: () => rootRoute,
      path: "/$organizationSlug/$competitionKey/$",
      component: () => (
        <PublicPortalLayout
          competition={publicCompetitionFixture}
          portalRef={portalRefFixture}
          section={scenario === "standingsDeducted" ? "standings" : null}
          sharePath={
            scenario === "team" || scenario === "teamEmpty"
              ? portalTeamPath(portalRefFixture, publicTeamFixture.ref)
              : undefined
          }
        >
          {portalBody(scenario)}
        </PublicPortalLayout>
      ),
    });
    const entry = scenario.startsWith("organization")
      ? `/${portalRefFixture.organizationSlug}`
      : portalTeamPath(portalRefFixture, publicTeamFixture.ref);
    return createRouter({
      routeTree: rootRoute.addChildren([home, organization, portal]),
      history: createMemoryHistory({ initialEntries: [entry] }),
    });
  }, [scenario]);
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <RouterProvider router={router} />
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Public portal/Organization and team",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  args: { scenario: "organization", locale: "es" },
  argTypes: {
    scenario: { control: "select", options: SCENARIOS },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => <PageStory key={`${args.scenario}-${args.locale}`} {...args} />,
} satisfies Meta<{ readonly scenario: Scenario; readonly locale: Locale }>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Organization: Story = {
  name: "Organización",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("heading", { level: 1, name: "Liga Norte" }),
    ).resolves.toBeVisible();
    const list = within(await canvas.findByRole("list", { name: "Competiciones" }));
    await expect(list.getByRole("link", { name: /^Liga Norte Apertura/ })).toHaveAttribute(
      "href",
      "/liga-norte/cmp_apertura",
    );
    await expect(list.getByRole("link", { name: "Ver partidos de Copa Invierno" })).toHaveAttribute(
      "href",
      "/liga-norte/cmp_copa/calendar",
    );
  },
};
export const OrganizationDirectory: Story = {
  name: "Organización con filtros",
  args: { scenario: "organizationDirectory" },
};
export const OrganizationEmpty: Story = {
  name: "Organización sin torneos en la lista",
  args: { scenario: "organizationEmpty" },
};
export const OrganizationLoading: Story = {
  name: "Cargando organización",
  args: { scenario: "organizationLoading" },
};
export const OrganizationError: Story = {
  name: "Error de organización",
  args: { scenario: "organizationError" },
};
export const OrganizationNotFound: Story = {
  name: "Organización no disponible",
  args: { scenario: "organizationNotFound" },
};
export const Team: Story = {
  name: "Equipo",
  args: { scenario: "team" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("heading", { level: 2, name: "Real Sur" }),
    ).resolves.toBeVisible();
    await expect(canvas.getByRole("link", { name: "Ver partidos" })).toHaveAttribute(
      "href",
      "/liga-norte/cmp_apertura/calendar?team=Real+Sur",
    );
    await expect(canvas.getByRole("link", { name: "Equipos" })).toHaveAttribute(
      "aria-current",
      "location",
    );
    await expect(canvas.findByText("3 puntos descontados por sanción")).resolves.toBeTruthy();
  },
};
export const TeamEmpty: Story = { name: "Equipo sin datos", args: { scenario: "teamEmpty" } };
export const TeamLoading: Story = { name: "Cargando equipo", args: { scenario: "teamLoading" } };
export const TeamNotFound: Story = {
  name: "Equipo no disponible",
  args: { scenario: "teamNotFound" },
};
export const StandingsDeducted: Story = {
  name: "Tabla con sanción",
  args: { scenario: "standingsDeducted" },
};
export const TeamEnglish: Story = {
  name: "Team (English)",
  args: { scenario: "team", locale: "en" },
};
