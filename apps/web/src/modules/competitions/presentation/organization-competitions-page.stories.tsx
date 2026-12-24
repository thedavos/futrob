import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useNavigate,
} from "@tanstack/react-router";
import type { CompetitionDto } from "@futrob/api-contracts";
import { expect, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { effectiveAccessQueryKey } from "@/shared/presentation/query/use-effective-permissions.ts";
import { OrganizationCompetitionsPage } from "./organization-competitions-page.tsx";
import { organizationCompetitionsSearchSchema } from "./organization-competitions-search.ts";

const ORG_ID = "org-story";
const LOADING_LABEL = "Cargando competiciones…";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "1.5rem" },
    paddingBlock: "1.5rem",
  },
  narrow: {
    width: 390,
    paddingInline: "1rem",
  },
});

const mobileViewport = {
  viewport: {
    options: {
      phone390: {
        name: "Phone 390",
        styles: { width: "390px", height: "844px" },
        type: "mobile",
      },
    },
  },
};

const SCENARIO_IDS = [
  "ready",
  "readOnly",
  "loading",
  "empty",
  "forbiddenEmpty",
  "forbidden",
  "error",
] as const;

type ScenarioId = (typeof SCENARIO_IDS)[number];

type StoryArgs = {
  readonly scenario: ScenarioId;
  readonly locale?: Locale;
  readonly narrow?: boolean;
  /** Query string the list opens with, as a shared link would carry it. */
  readonly search?: string;
};

function competition(
  overrides: Pick<CompetitionDto, "id" | "name" | "status"> & Partial<CompetitionDto>,
): CompetitionDto {
  return {
    organizationId: ORG_ID,
    modality: "fc-clubs",
    exploreListing: "listed",
    resultSource: "ea-clubs",
    manualPlayerStatsEnabled: false,
    gameEdition: "FC 26",
    platform: "playstation",
    region: "south-america",
    timeZone: "America/Lima",
    format: "league",
    teams: { min: 2, max: 16 },
    schedule: { startsOn: "2026-10-18", endsOn: null },
    cover: { kind: "preset", preset: "league" },
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-10-05T12:00:00.000Z",
    approvedTeamsCount: 12,
    ...overrides,
  };
}

const published = competition({
  id: "league",
  name: "Liga Metropolitana",
  status: "published",
  approvedTeamsCount: 16,
  teams: { min: 2, max: 16 },
});

const draft = competition({
  id: "cup",
  name: "Copa de otoño",
  status: "draft",
  format: "knockout",
  cover: { kind: "preset", preset: "cup" },
  approvedTeamsCount: undefined,
  schedule: { startsOn: null, endsOn: null },
  updatedAt: "2026-09-20T12:00:00.000Z",
});

const registration = competition({
  id: "open",
  name: "Apertura Nocturna",
  status: "registration",
  approvedTeamsCount: 8,
  teams: { min: 4, max: 12 },
});

const paused = competition({
  id: "supercup",
  name: "Supercopa Continental",
  status: "paused",
  approvedTeamsCount: 6,
  teams: { min: 2, max: null },
});

const finished = competition({
  id: "invitational",
  name: "Torneo Invitacional",
  status: "finished",
  approvedTeamsCount: 8,
  teams: { min: 4, max: 8 },
});

const FIVE_COMPETITIONS = [published, draft, registration, paused, finished] as const;

function OrganizationCompetitionsStoryShell({
  locale = "es",
  narrow = false,
  scenario,
  search = "",
}: StoryArgs) {
  const client = useMemo(() => {
    configureCompetitionsStory({
      organizationCompetitions:
        scenario === "loading"
          ? "pending"
          : scenario === "error"
            ? "error"
            : scenario === "forbidden"
              ? "forbidden"
              : scenario === "empty" || scenario === "forbiddenEmpty"
                ? { competitions: [] }
                : { competitions: [...FIVE_COMPETITIONS] },
    });
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
        mutations: { retry: false },
      },
    });
    const canCreate = scenario !== "forbiddenEmpty" && scenario !== "readOnly";
    queryClient.setQueryData(
      effectiveAccessQueryKey({ organizationId: ORG_ID }, [COMPETITION_PERMISSION.update]),
      {
        actorId: "actor-story",
        scope: { organizationId: ORG_ID },
        roles: [],
        permissions: [
          {
            permission: COMPETITION_PERMISSION.update,
            allowed: canCreate,
            decidedAt: "organization",
          },
        ],
      },
    );
    return queryClient;
  }, [scenario]);

  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/",
      validateSearch: organizationCompetitionsSearchSchema,
      component: function CompetitionsStoryPage() {
        const query = indexRoute.useSearch();
        const navigate = useNavigate();
        return (
          <OrganizationCompetitionsPage
            onSearchChange={(next) => {
              void navigate({
                to: "/orgs/$orgId/competitions",
                params: { orgId: ORG_ID },
                replace: true,
                search: next,
              });
            }}
            organizationId={ORG_ID}
            organizationName="Liga Andina"
            search={query}
          />
        );
      },
    });
    const destination = (path: string, label: string) =>
      createRoute({
        getParentRoute: () => rootRoute,
        path,
        component: () => <p>{label}</p>,
      });
    return createRouter({
      routeTree: rootRoute.addChildren([
        indexRoute,
        destination("/orgs/$orgId", "Inicio organización"),
        destination("/orgs/$orgId/competitions/new", "Nueva competición"),
        destination("/orgs/$orgId/competitions/$competitionId", "Detalle de competición"),
        destination("/orgs/$orgId/competitions/$competitionId/setup", "Configuración"),
        destination("/orgs/$orgId/competitions/$competitionId/teams", "Equipos"),
        destination("/orgs/$orgId/competitions/$competitionId/encounters", "Enfrentamientos"),
      ]),
      history: createMemoryHistory({
        initialEntries: [`/orgs/${ORG_ID}/competitions/${search}`],
      }),
    });
  }, [search]);

  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
        <div {...applyProps(undefined, undefined, styles.frame, narrow && styles.narrow)}>
          <RouterProvider router={router} />
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Organizer/Competitions",
  parameters: { layout: "fullscreen" },
  args: { scenario: "ready", locale: "es", narrow: false },
  argTypes: {
    scenario: { control: "select", options: [...SCENARIO_IDS] },
    locale: { control: "inline-radio", options: ["es", "en"] },
    narrow: { control: "boolean" },
  },
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

function story(name: string, args: StoryArgs, play?: Story["play"], extra?: Partial<Story>): Story {
  return {
    name,
    args,
    parameters: { a11y: { test: "error" }, ...extra?.parameters },
    globals: extra?.globals,
    render: (storyArgs) => (
      <OrganizationCompetitionsStoryShell
        key={`${storyArgs.scenario}-${storyArgs.locale ?? "es"}-${storyArgs.narrow ? "narrow" : "wide"}-${storyArgs.search ?? ""}`}
        locale={storyArgs.locale}
        narrow={storyArgs.narrow}
        scenario={storyArgs.scenario}
        search={storyArgs.search}
      />
    ),
    play,
  };
}

export const Playground = story("Playground", { scenario: "ready" });

export const Ready = story("Con datos", { scenario: "ready" }, async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.findByRole("heading", { name: "Competiciones" })).resolves.toBeVisible();
  await expect(canvas.getByRole("button", { name: "Crear competición" })).toHaveAttribute(
    "href",
    "/orgs/org-story/competitions/new",
  );
  await canvas.findByRole("list", { name: "Activas" });
  await expect(canvas.getByRole("link", { name: "Liga Metropolitana" })).toHaveAttribute(
    "href",
    "/orgs/org-story/competitions/league",
  );
  await expect(canvas.getByText("16 / 16")).toBeVisible();
  await expect(canvas.getByText("Sin datos")).toBeVisible();
  await expect(canvas.getByRole("link", { name: "Copa de otoño" })).toHaveAttribute(
    "href",
    "/orgs/org-story/competitions/cup/setup",
  );
  await userEvent.click(canvas.getByRole("button", { name: /Finalizadas y archivadas/ }));
  await expect(canvas.findByRole("link", { name: "Torneo Invitacional" })).resolves.toBeVisible();
  await userEvent.click(canvas.getByRole("button", { name: /Borradores/ }));
  await expect(canvas.queryByRole("link", { name: "Copa de otoño" })).toBeNull();
  await expect(canvas.getByRole("link", { name: "Liga Metropolitana" })).toBeVisible();
});

export const FilterAndOrder = story(
  "Estado y orden",
  { scenario: "ready" },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const popup = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("combobox", { name: "Ordenar competiciones" }));
    await userEvent.click(await popup.findByRole("option", { name: "Nombre A–Z" }));
    const active = within(await canvas.findByRole("list", { name: "Activas" }));
    await waitFor(() =>
      expect(active.getAllByRole("link")[0]).toHaveTextContent("Apertura Nocturna"),
    );
    await userEvent.click(canvas.getByRole("combobox", { name: "Estado" }));
    await userEvent.click(await popup.findByRole("option", { name: "Inscripciones abiertas" }));
    await waitFor(() =>
      expect(canvas.queryByRole("link", { name: "Liga Metropolitana" })).toBeNull(),
    );
    await expect(canvas.getByRole("link", { name: "Apertura Nocturna" })).toBeVisible();
    await expect(canvas.getByRole("combobox", { name: "Ordenar competiciones" })).toHaveTextContent(
      "Nombre A–Z",
    );
    // The accessibility check runs next; the menu's focus guards fail it while it fades out.
    await waitFor(() => expect(popup.queryByRole("listbox")).toBeNull());
  },
);

export const ReadyNarrow = story(
  "Con datos · 390",
  { scenario: "ready", narrow: true },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("heading", { name: "Competiciones" })).resolves.toBeVisible();
    await expect(canvas.getByRole("button", { name: "Crear competición" })).toBeVisible();
    const list = await canvas.findByRole("list", { name: "Activas" });
    await expect(within(list).getByRole("link", { name: "Liga Metropolitana" })).toBeVisible();
    await expect(within(list).getByText("16 / 16")).toBeVisible();
    await expect(canvas.getByText("Sin datos")).toBeVisible();
  },
  {
    globals: { viewport: { value: "phone390", isRotated: false } },
    parameters: mobileViewport,
  },
);

export const ReadyEnglish = story(
  "Ready · EN",
  { scenario: "ready", locale: "en" },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("heading", { name: "Competitions" })).resolves.toBeVisible();
    await expect(canvas.getByRole("button", { name: "Create competition" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: /^Active/ })).toBeVisible();
    await expect(canvas.getByText("No data")).toBeVisible();
  },
);

export const ReadOnly = story(
  "Solo lectura (sin permiso crear)",
  { scenario: "readOnly" },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("list", { name: "Activas" })).resolves.toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Crear competición" })).toBeNull();
  },
);

export const Loading = story("Cargando", { scenario: "loading" }, async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.findByRole("heading", { name: "Competiciones" })).resolves.toBeVisible();
  const status = await canvas.findByRole("status");
  await waitFor(() => expect(status).toHaveTextContent(LOADING_LABEL));
  await expect(status.closest("[aria-busy='true']")).toBeNull();
  const busyRegion = canvasElement.querySelector("[aria-busy='true']");
  await expect(busyRegion).not.toBeNull();
  await expect(busyRegion?.contains(status)).toBe(false);
  await expect(canvas.queryByRole("heading", { name: "Sin competiciones todavía" })).toBeNull();
});

export const LoadingNarrow = story(
  "Cargando · 390",
  { scenario: "loading", narrow: true },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status");
    await waitFor(() => expect(status).toHaveTextContent(LOADING_LABEL));
    const busyRegion = canvasElement.querySelector<HTMLElement>("[aria-busy='true']");
    await expect(busyRegion ? busyRegion.scrollWidth <= busyRegion.clientWidth : false).toBe(true);
  },
  {
    globals: { viewport: { value: "phone390", isRotated: false } },
    parameters: mobileViewport,
  },
);

export const Empty = story(
  "Sin competiciones",
  { scenario: "empty" },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("heading", { name: "Sin competiciones todavía" }),
    ).resolves.toBeVisible();
    const create = canvas.getByRole("button", { name: "Nueva competición" });
    await expect(create).toHaveAttribute("href", "/orgs/org-story/competitions/new");
    await expect(canvas.queryByRole("button", { name: "Crear competición" })).toBeNull();
  },
);

export const ErrorState = story("Error", { scenario: "error" }, async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(
    canvas.findByText(
      "No se pudieron cargar las competiciones. Comprueba la conexión e inténtalo de nuevo.",
    ),
  ).resolves.toBeVisible();
  await expect(canvas.getByRole("button", { name: "Reintentar" })).toBeVisible();
  await expect(canvas.queryByRole("heading", { name: "Sin competiciones todavía" })).toBeNull();
});

export const Forbidden = story(
  "Acceso denegado",
  { scenario: "forbidden" },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("heading", { name: "No puedes ver las competiciones" }),
    ).resolves.toBeVisible();
    await expect(canvas.getByRole("link", { name: "Volver a la organización" })).toHaveAttribute(
      "href",
      "/orgs/org-story",
    );
  },
);

export const ForbiddenEmpty = story(
  "Vacío sin permiso crear",
  { scenario: "forbiddenEmpty" },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("heading", { name: "Sin competiciones todavía" }),
    ).resolves.toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Nueva competición" })).toBeNull();
  },
);

export const FilteredEmpty = story(
  "Filtrado sin resultados",
  { scenario: "ready", search: "?q=inexistente" },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("heading", { name: "Ninguna competición coincide" }),
    ).resolves.toBeVisible();
    await expect(canvas.getByRole("button", { name: "Crear competición" })).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Sin competiciones todavía" })).toBeNull();
  },
);

export const FilteredNarrow = story(
  "Filtrado · 390",
  { scenario: "ready", narrow: true, search: "?tab=drafts" },
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("combobox", { name: "Estado" })).resolves.toHaveTextContent(
      "Borrador",
    );
    await expect(canvas.findByRole("link", { name: "Copa de otoño" })).resolves.toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Liga Metropolitana" })).toBeNull();
  },
  {
    globals: { viewport: { value: "phone390", isRotated: false } },
    parameters: mobileViewport,
  },
);
