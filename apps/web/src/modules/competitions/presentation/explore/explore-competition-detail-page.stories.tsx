import { competitionApplySearchSchema } from "./competition-apply-search.ts";
import { publicRulesFixture } from "@/modules/public-portal/presentation/public-portal.fixtures.ts";
import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  useRouter,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, userEvent, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import { configureOrganizationsStory } from "@/modules/organizations/presentation/organizations-story-client.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ExploreCompetitionDetailPage } from "./explore-competition-detail-page.tsx";
import {
  exploreCompetitionFixture,
  exploreAccessibleFixture,
  seedExploreAccess,
  exploreMembershipsFixture,
} from "./explore-competitions.fixtures.ts";

const styles = stylex.create({
  frame: {
    display: "flex",
    minHeight: "100svh",
    flexDirection: "column",
    backgroundColor: colors.background,
    paddingInline: "1.5rem",
    paddingBlock: "1.5rem",
  },
});

const SCENARIO_IDS = [
  "ready",
  "visitorPortal",
  "participant",
  "unlisted",
  "denied",
  "uncapped",
  "handoff",
  "applicationError",
  "accessError",
  "rulesError",
  "missingPortal",
  "english",
  "loading",
  "notFound",
  "error",
  "manager",
  "registrationOpen",
  "applicationPending",
  "applicationApproved",
  "applicationRejected",
] as const;
type ScenarioId = (typeof SCENARIO_IDS)[number];

type StoryArgs = {
  readonly scenario: ScenarioId;
};

const visitorOrganization = {
  ...exploreCompetitionFixture().organization,
  slug: "liga-cuervos",
  logo: { kind: "upload", key: "organization-logos/org-cuervos/crest.webp" },
} as const;
const registrationFixture = {
  ...exploreCompetitionFixture({
    competition: { status: "registration", schedule: { startsOn: "2026-08-15", endsOn: null } },
    approvedTeamCount: 3,
  }),
  organization: visitorOrganization,
};

const APPLICATION_STATUS = {
  applicationPending: "pending",
  applicationApproved: "approved",
  applicationRejected: "rejected",
} as const;

function configureScenario(id: ScenarioId): void {
  configureOrganizationsStory({ memberships: { memberships: [] } });
  configureCompetitionsStory({
    competitions: exploreAccessibleFixture([]),
    exploreDetail: exploreCompetitionFixture(),
    application: { application: null },
  });
  switch (id) {
    case "participant":
    case "missingPortal":
      configureOrganizationsStory({ memberships: exploreMembershipsFixture("staff") });
      configureCompetitionsStory({
        competitions: exploreAccessibleFixture(),
        exploreDetail: exploreCompetitionFixture({ competition: { format: "league-playoffs" } }),
      });
      return;
    case "visitorPortal":
    case "english":
    case "unlisted":
    case "rulesError":
      configureCompetitionsStory({
        exploreDetail: {
          ...exploreCompetitionFixture({
            competition: {
              format: "league-playoffs",
              exploreListing: id === "unlisted" ? "unlisted" : "listed",
            },
          }),
          organization: visitorOrganization,
        },
      });
      return;
    case "denied":
      configureCompetitionsStory({ exploreDetail: "denied" });
      return;
    case "accessError":
      configureCompetitionsStory({ competitions: "error", exploreDetail: registrationFixture });
      return;
    case "applicationError":
      configureCompetitionsStory({ application: "error", exploreDetail: registrationFixture });
      return;
    case "uncapped":
      configureCompetitionsStory({
        exploreDetail: exploreCompetitionFixture({
          competition: {
            cover: { kind: "upload", key: "competition-covers/missing.webp" },
            name: "Liga Internacional de Clubes de Sudamérica",
            teams: { min: 4, max: null },
            schedule: { startsOn: null, endsOn: null },
          },
        }),
      });
      return;
    case "ready":
      return;
    case "loading":
      configureCompetitionsStory({ exploreDetail: "pending" });
      return;
    case "notFound":
      configureCompetitionsStory({ exploreDetail: "not-found" });
      return;
    case "error":
      configureCompetitionsStory({ exploreDetail: "error" });
      return;
    case "manager":
      configureOrganizationsStory({ memberships: exploreMembershipsFixture("organizer") });
      return;
    case "handoff":
    case "registrationOpen":
      configureCompetitionsStory({ exploreDetail: registrationFixture });
      return;
    case "applicationPending":
    case "applicationApproved":
    case "applicationRejected":
      configureCompetitionsStory({
        exploreDetail: registrationFixture,
        application: {
          application: {
            entryId: "entry-story",
            status: APPLICATION_STATUS[id],
            teamId: "team-story",
            teamName: "Los Postulantes",
            createdAt: "2026-09-27T12:00:00.000Z",
          },
        },
      });
      return;
    default: {
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}

function DetailStoryShell({ scenario }: { readonly scenario: ScenarioId }) {
  const client = useMemo(() => {
    configureScenario(scenario);
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
        mutations: { retry: false },
      },
    });
    seedExploreAccess(client, exploreCompetitionFixture().competition, scenario === "manager");
    return client;
  }, [scenario]);

  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const detailRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/competitions/$competitionId",
      validateSearch: competitionApplySearchSchema,
      component: function DetailRoutePage() {
        const { apply, teamName } = detailRoute.useSearch();
        const { competitionId } = detailRoute.useParams();
        return (
          <ExploreCompetitionDetailPage
            competitionId={competitionId}
            application={apply ? { teamName: teamName ?? "" } : null}
            readRules={async () =>
              scenario === "rulesError"
                ? { status: "error" }
                : scenario === "missingPortal"
                  ? { status: "not_found" }
                  : { status: "ready", data: { rules: publicRulesFixture } }
            }
          />
        );
      },
    });
    const exploreRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/competitions/explore",
      component: () => <p>Explorar</p>,
    });
    const competitionsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/competitions",
      component: () => <p>Mis competiciones</p>,
    });
    const manageRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId",
      component: () => <p>Gestionar competición</p>,
    });
    const matchesRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/competitions/$competitionId/matches",
      component: function MatchDestination() {
        const router = useRouter();
        return (
          <>
            <p>Partidos de la competición</p>
            <button type="button" onClick={() => router.history.back()}>
              Volver
            </button>
          </>
        );
      },
    });
    return createRouter({
      routeTree: rootRoute.addChildren([
        detailRoute,
        exploreRoute,
        competitionsRoute,
        manageRoute,
        matchesRoute,
      ]),
      history: createMemoryHistory({
        initialEntries: [
          scenario === "handoff"
            ? "/player/competitions/competition-liga-nocturna?apply=true&teamName=Club%20Norte&clubAssociation=failed"
            : "/player/competitions/competition-liga-nocturna",
        ],
      }),
    });
  }, [scenario]);

  return (
    <QueryClientProvider client={client}>
      <I18nProvider
        initialLocale={scenario === "english" ? "en" : "es"}
        persistLocale={async () => undefined}
      >
        <div {...applyProps(undefined, undefined, styles.frame)}>
          <RouterProvider router={router} />
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Player/Competitions/Detail",
  parameters: { layout: "fullscreen" },
  args: { scenario: "ready" },
  argTypes: {
    scenario: { control: "select", options: [...SCENARIO_IDS] },
  },
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Ready: Story = {
  render: (args) => <DetailStoryShell key={args.scenario} scenario={args.scenario} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Liga Nocturna" })).toBeVisible();
    await expect(canvas.getByText("Liga Cuervos")).toBeVisible();
    await expect(canvas.getByText("Liga")).toBeVisible();
    await expect(await canvas.findByText("Inscripciones cerradas")).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Ver portal público" })).toBeNull();
    await expect(
      canvas.getByRole("button", { name: "Copiar enlace para jugadores" }),
    ).toBeVisible();
  },
};

export const Loading: Story = {
  args: { scenario: "loading" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status", { name: "Cargando competición…" })).toBeVisible();
  },
};

export const NotFound: Story = {
  args: { scenario: "notFound" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Competición no disponible" }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Volver a explorar" })).toHaveAttribute(
      "href",
      "/player/competitions/explore",
    );
  },
};

export const Manager: Story = {
  args: { scenario: "manager" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const manage = await canvas.findByRole("link", { name: "Gestionar" });
    await expect(manage).toHaveAttribute(
      "href",
      "/orgs/org-cuervos/competitions/competition-liga-nocturna",
    );
  },
};

export const Mobile: Story = {
  args: { scenario: "ready" },
  globals: { viewport: { value: "mobile1" } },
  render: Ready.render,
};

export const RegistrationOpen: Story = {
  args: { scenario: "registrationOpen" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Inscripciones abiertas")).toBeVisible();
    const submit = await canvas.findByRole("button", { name: "Enviar solicitud" });
    await expect(submit).toBeDisabled();
    await expect(canvas.getByText("Fecha de inicio")).toBeVisible();
    await expect(canvas.getByText("America/Lima")).toBeVisible();
    await expect(canvas.getByRole("progressbar", { name: "Equipos inscritos" })).toHaveAttribute(
      "aria-valuetext",
      "3 de 12 equipos",
    );
    await expect(canvas.getByText(/Liga Cuervos revisará tu solicitud/)).toBeVisible();
    await userEvent.type(canvas.getByLabelText("Nombre del equipo"), "Los Postulantes");
    await userEvent.click(submit);
    await expect(await canvas.findByText("Solicitud enviada")).toBeVisible();
    await expect(
      canvas.getByText("Los Postulantes espera la revisión del organizador."),
    ).toBeVisible();
  },
};

export const ApplicationPending: Story = {
  args: { scenario: "applicationPending" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Solicitud enviada")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Enviar solicitud" })).toBeNull();
  },
};

export const ApplicationApproved: Story = {
  args: { scenario: "applicationApproved" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Equipo inscrito")).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Ver partidos de la competición" }),
    ).toHaveAttribute("href", "/player/competitions/competition-liga-nocturna/matches");
  },
};

export const ApplicationRejected: Story = {
  args: { scenario: "applicationRejected" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Solicitud rechazada")).toBeVisible();
  },
};

export const Participant: Story = {
  args: { scenario: "participant" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(
      await c.findByRole("link", { name: "Ver partidos de la competición" }),
    ).toHaveAttribute("href", "/player/competitions/competition-liga-nocturna/matches");
    await expect(c.queryByRole("link", { name: "Gestionar" })).toBeNull();
    await expect(await c.findByRole("link", { name: "Ver portal público" })).toHaveAttribute(
      "href",
      "/liga-cuervos/competition-liga-nocturna",
    );
    await expect(await c.findByRole("link", { name: "Ver reglamento completo" })).toHaveAttribute(
      "href",
      "/liga-cuervos/competition-liga-nocturna/rules",
    );
    await expect(c.getByRole("button", { name: "Copiar enlace público" })).toBeVisible();
    await expect(c.getByRole("progressbar")).toBeVisible();
    await expect(c.getByText("Fechas")).toBeVisible();
    await expect(c.getAllByText("Victoria").length).toBeGreaterThan(0);
  },
};
export const VisitorPortal: Story = {
  args: { scenario: "visitorPortal" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(await c.findByRole("link", { name: "Ver reglamento completo" })).toHaveAttribute(
      "href",
      "/liga-cuervos/competition-liga-nocturna/rules",
    );
    await expect(c.getByRole("link", { name: "Ver portal público" })).toHaveAttribute(
      "href",
      "/liga-cuervos/competition-liga-nocturna",
    );
    await expect(c.getByRole("button", { name: "Copiar enlace público" })).toBeVisible();
    await expect(c.getByText("Inscripciones cerradas")).toBeVisible();
    await expect(c.queryByRole("link", { name: "Gestionar" })).toBeNull();
    await expect(c.queryByRole("link", { name: "Ver partidos de la competición" })).toBeNull();
  },
};
export const Unlisted: Story = {
  args: { scenario: "unlisted" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("link", { name: "Ver reglamento completo" });
    await expect(c.queryByRole("button", { name: "Copiar enlace público" })).toBeNull();
    await expect(c.getByRole("button", { name: "Copiar enlace para jugadores" })).toBeVisible();
  },
};
export const Handoff: Story = {
  args: { scenario: "handoff" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const input = await c.findByRole("textbox", { name: "Nombre del equipo" });
    await expect(input).toHaveValue("Club Norte");
    await expect(input).toHaveFocus();
    await expect(c.queryByRole("link", { name: "Ver portal público" })).toBeNull();
  },
};
export const Denied: Story = {
  args: { scenario: "denied" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("heading", { name: "No tienes acceso a esta competición" });
    await expect(c.getByRole("link", { name: "Volver a explorar" })).toBeVisible();
    await expect(c.queryByRole("button", { name: /Copiar/ })).toBeNull();
  },
};
export const Uncapped: Story = {
  args: { scenario: "uncapped" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByText("Fechas por confirmar");
    await expect(c.queryByRole("progressbar")).toBeNull();
  },
};
export const ErrorState: Story = {
  args: { scenario: "error" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(await c.findByRole("button", { name: "Reintentar" })).toBeVisible();
  },
};
export const AccessError: Story = {
  args: { scenario: "accessError" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("button", { name: "Reintentar" });
    await expect(c.queryByRole("textbox")).toBeNull();
  },
};
export const ApplicationError: Story = {
  args: { scenario: "applicationError" },
  render: Ready.render,
  play: AccessError.play,
};
export const RulesError: Story = {
  args: { scenario: "rulesError" },
  render: Ready.render,
  play: ErrorState.play,
};
export const MissingPortal: Story = {
  args: { scenario: "missingPortal" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("link", { name: "Ver partidos de la competición" });
    await expect(c.queryByRole("link", { name: "Ver portal público" })).toBeNull();
  },
};
export const English: Story = { args: { scenario: "english" }, render: Ready.render };

export const MatchReturn: Story = {
  args: { scenario: "applicationApproved" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const link = await c.findByRole("link", { name: "Ver partidos de la competición" });
    link.focus();
    await userEvent.keyboard("{Enter}");
    const back = await c.findByRole("button", { name: "Volver" });
    back.focus();
    await userEvent.keyboard("{Enter}");
    await expect(await c.findByText("Equipo inscrito")).toBeVisible();
  },
};
export const Retry: Story = {
  args: { scenario: "error" },
  render: Ready.render,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const retry = await c.findByRole("button", { name: "Reintentar" });
    configureCompetitionsStory({ exploreDetail: exploreCompetitionFixture() });
    await userEvent.click(retry);
    await expect(await c.findByRole("heading", { name: "Liga Nocturna" })).toBeVisible();
  },
};

export const ApplyForm: Story = { args: { scenario: "registrationOpen" }, render: Ready.render };
