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
import { expect, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { OrganizationPlanPageView, type OrganizationPlanState } from "./organization-plan-page.tsx";
import type { PlanRequestControls } from "./organization-plan-sections.tsx";
import {
  freePlanFixture,
  proPlanFixture,
  publicPlansFixture,
} from "./organization-plan.fixtures.ts";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "2.5rem" },
    paddingBlock: "1.5rem",
  },
  narrow: { width: 360, paddingInline: "1rem" },
});

const noop = () => undefined;

const organizerRequest: PlanRequestControls = {
  canRequest: true,
  busy: false,
  failure: null,
  onRequest: noop,
  onCancel: noop,
};

const readyCatalog = { kind: "ready", plans: publicPlansFixture } as const;

const STATES = {
  free: {
    kind: "ready",
    plan: freePlanFixture,
    catalog: readyCatalog,
    request: organizerRequest,
  },
  freeNearLimit: {
    kind: "ready",
    plan: {
      ...freePlanFixture,
      usage: { activeCompetitions: 0, staffMembers: 1 },
      quotas: [{ ...freePlanFixture.quotas[0]!, used: 50 }],
    },
    catalog: readyCatalog,
    request: organizerRequest,
  },
  freePending: {
    kind: "ready",
    plan: {
      ...freePlanFixture,
      pendingRequest: { planKey: "pro", requestedAt: "2026-11-09T10:00:00.000Z" },
    },
    catalog: readyCatalog,
    request: organizerRequest,
  },
  freeRequestError: {
    kind: "ready",
    plan: freePlanFixture,
    catalog: readyCatalog,
    request: { ...organizerRequest, failure: "request" },
  },
  freeStaff: {
    kind: "ready",
    plan: freePlanFixture,
    catalog: readyCatalog,
    request: { ...organizerRequest, canRequest: false },
  },
  freeAtLimit: {
    kind: "ready",
    plan: {
      ...freePlanFixture,
      usage: { activeCompetitions: 1, staffMembers: 2 },
      quotas: [{ ...freePlanFixture.quotas[0]!, used: 60 }],
    },
    catalog: readyCatalog,
    request: organizerRequest,
  },
  pro: {
    kind: "ready",
    plan: proPlanFixture,
    catalog: readyCatalog,
    request: organizerRequest,
  },
  loading: { kind: "loading" },
  forbidden: { kind: "forbidden" },
  error: { kind: "error", cause: "load", retry: noop },
  refreshError: {
    kind: "ready",
    plan: freePlanFixture,
    catalog: readyCatalog,
    refreshRetry: noop,
  },
} satisfies Record<string, OrganizationPlanState>;

type Scenario = keyof typeof STATES;

type StoryArgs = {
  readonly scenario: Scenario;
  readonly locale: Locale;
  readonly narrow?: boolean;
};

function OrganizationPlanStory({ locale, narrow = false, scenario }: StoryArgs) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const page = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/settings/plan",
      component: () => <OrganizationPlanPageView organizationId="org-1" state={STATES[scenario]} />,
    });
    const orgHome = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId",
      component: () => <p>Inicio organización</p>,
    });
    const pricing = createRoute({
      getParentRoute: () => rootRoute,
      path: "/pricing",
      component: () => <p>Destino</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([page, orgHome, pricing]),
      history: createMemoryHistory({ initialEntries: ["/orgs/org-1/settings/plan"] }),
    });
  }, [scenario]);
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <LiveStatusRegion />
      <div {...applyProps(undefined, undefined, styles.frame, narrow && styles.narrow)}>
        <RouterProvider router={router} />
      </div>
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Organization/Plan and usage",
  parameters: { layout: "fullscreen" },
  args: { scenario: "free", locale: "es" },
  argTypes: {
    scenario: { control: "select", options: Object.keys(STATES) },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => <OrganizationPlanStory key={`${args.scenario}-${args.locale}`} {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Free: Story = {
  name: "Gratis",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Gratis")).toBeVisible();
    await expect(canvas.getByText("Plan por defecto")).toBeVisible();
    await expect(canvas.getByText("12 de 60")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Disponibles en tu plan" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "En planes superiores" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Comparar y solicitar plan" }));
    const dialog = await within(document.body).findByRole("dialog", { name: "Comparar planes" });
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Solicitar Pro" })).toBeVisible(),
    );
    await expect(within(dialog).getByText("$9")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(within(document.body).queryByRole("dialog", { name: "Comparar planes" })).toBeNull(),
    );
  },
};

export const FreeNearLimit: Story = {
  name: "Gratis · cerca del límite (80%)",
  args: { scenario: "freeNearLimit" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("50 de 60")).toBeVisible();
    await expect(canvas.getByText("Quedan 10")).toBeVisible();
    const indicator = canvas
      .getByRole("progressbar", { name: "Sincronizaciones con EA este mes" })
      .querySelector("[data-slot='progress-indicator']");
    await expect(indicator).toHaveAttribute("data-tone", "warning");
  },
};

export const FreeNearLimitNarrow: Story = {
  name: "Gratis · cerca del límite · 360",
  args: { scenario: "freeNearLimit", narrow: true },
  parameters: { a11y: { test: "error" } },
};

export const FreePending: Story = {
  name: "Gratis · solicitud abierta",
  args: { scenario: "freePending" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/Pediste el plan Pro/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Cancelar solicitud" })).toBeVisible();
  },
};

export const FreeRequestError: Story = {
  name: "Gratis · error al solicitar",
  args: { scenario: "freeRequestError" },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(/No pudimos registrar tu solicitud/),
    ).toBeVisible();
  },
};

export const FreeStaff: Story = {
  name: "Gratis · staff (solo lectura)",
  args: { scenario: "freeStaff" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(/Solo el organizador puede pedir/),
    ).toBeVisible();
  },
};

export const FreeAtLimit: Story = {
  name: "Gratis · cupo agotado (100%)",
  args: { scenario: "freeAtLimit" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("60 de 60")).toBeVisible();
    const indicator = canvas
      .getByRole("progressbar", { name: "Sincronizaciones con EA este mes" })
      .querySelector("[data-slot='progress-indicator']");
    await expect(indicator).toHaveAttribute("data-tone", "danger");
    await expect(
      canvas.getByText(
        /Los enfrentamientos en curso se resuelven con los partidos ya sincronizados/,
      ),
    ).toBeVisible();
    await expect(canvas.getByText(/Llegaste al límite de competiciones activas/)).toBeVisible();
  },
};

export const Pro: Story = {
  name: "Pro con historial",
  args: { scenario: "pro" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Acuerdo comercial")).toBeVisible();
    await expect(canvas.getByText("Activo")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Próximamente" })).toBeVisible();
    const table = canvas.getByRole("table");
    await expect(table).toBeVisible();
    await expect(within(table).getByRole("columnheader", { name: "Cambio" })).toBeVisible();
    await expect(within(table).getByRole("columnheader", { name: "Motivo" })).toBeVisible();
    await expect(within(table).getByRole("columnheader", { name: "Fecha" })).toBeVisible();
    await expect(canvasElement.querySelector("[data-slot='table-container']")).toHaveAttribute(
      "tabindex",
      "0",
    );
  },
};

export const InspectUsage: Story = {
  name: "Pro · Comparar cupos",
  args: { scenario: "pro" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "5 formatos de competición" }));
    const dialog = await within(document.body).findByRole("dialog", {
      name: "5 formatos de competición",
    });
    await waitFor(() => expect(within(dialog).getByText("Sistema suizo")).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "Competiciones activas" }));
    const comparison = canvas.getByRole("region", { name: "Competiciones activas" });
    await expect(within(comparison).getByText("Sin límite")).toBeVisible();
  },
};

export const ProEnglishNarrow: Story = {
  name: "Pro · EN 360",
  args: { scenario: "pro", locale: "en", narrow: true },
  parameters: { a11y: { test: "error" } },
};

export const Loading: Story = {
  name: "Cargando",
  args: { scenario: "loading" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status");
    await waitFor(() => expect(status).toHaveTextContent("Cargando el plan…"));
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    const busyGrid = canvasElement.querySelector("[aria-busy='true']");
    await expect(busyGrid).not.toBeNull();
    await expect(busyGrid?.contains(status)).toBe(false);
    await expect(canvas.getByRole("heading", { name: "Uso" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Plan actual" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Incluido en tu plan" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Cambios de plan" })).toBeVisible();
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(canvas.queryByRole("columnheader")).toBeNull();
    const changesTable = canvasElement.querySelector("[data-slot='table-container']");
    await expect(changesTable).toHaveAttribute("tabindex", "-1");
    await expect(changesTable?.closest("[aria-hidden='true']")).not.toBeNull();
    await userEvent.tab();
    await expect(changesTable).not.toHaveFocus();
    await expect(canvas.queryByRole("button", { name: /Comparar/ })).toBeNull();
    await expect(canvas.queryByText("Todavía no hubo cambios de plan.")).toBeNull();
    await expect(canvas.queryByText("Gratis")).toBeNull();
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando · 360",
  args: { scenario: "loading", narrow: true },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status");
    await waitFor(() => expect(status).toHaveTextContent("Cargando el plan…"));
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    await expect(canvas.getByRole("heading", { name: "Uso" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Cambios de plan" })).toBeVisible();
    await expect(canvas.queryByRole("table")).toBeNull();
  },
};

export const Forbidden: Story = {
  name: "Sin permiso",
  args: { scenario: "forbidden" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No puedes ver el plan")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Volver a la organización" })).toHaveAttribute(
      "href",
      "/orgs/org-1",
    );
  },
};

export const LoadError: Story = { name: "Error", args: { scenario: "error" } };

export const RefreshError: Story = {
  name: "Error al actualizar",
  args: { scenario: "refreshError" },
};
