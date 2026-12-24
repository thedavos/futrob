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
import { expect, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { CompetitionDto } from "@futrob/api-contracts";
import { BILLING_PERMISSION } from "@futrob/billing";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { effectiveAccessQueryKey } from "@/shared/presentation/query/use-effective-permissions.ts";
import { OrganizationSettingsPage } from "./organization-settings-page.tsx";
import {
  configureOrganizationsStory,
  STORY_ORGANIZATION_PROFILE,
  type OrganizationsLogoStoryState,
  type OrganizationsProfileStoryState,
  type OrganizationsSlugStoryState,
} from "./organizations-story-client.ts";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "1.5rem" },
    paddingBlock: "1.5rem",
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

const ORG = "org-story";

function storyCompetition(status: CompetitionDto["status"]): CompetitionDto {
  return {
    id: `comp-${status}`,
    organizationId: ORG,
    name: status === "published" ? "Liga Story" : "Borrador Story",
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
    schedule: { startsOn: "2026-10-12", endsOn: null },
    cover: { kind: "preset", preset: "league" },
    status,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-10-05T12:00:00.000Z",
  };
}

type StoryArgs = {
  readonly locale: Locale;
  readonly canEdit: boolean;
  readonly canMembers?: boolean;
  readonly canPlan?: boolean;
  readonly canAudit?: boolean;
  readonly portalPublished?: boolean;
  readonly profileLoad: "success" | "pending" | "error";
  readonly profileSave: OrganizationsProfileStoryState;
  readonly slugCheck: OrganizationsSlugStoryState;
  readonly logo: OrganizationsLogoStoryState;
  readonly storedLogo: boolean;
};

function SettingsStoryShell(args: StoryArgs) {
  const client = useMemo(() => {
    configureCompetitionsStory({
      organizationCompetitions: {
        competitions: [storyCompetition(args.portalPublished === false ? "draft" : "published")],
      },
    });
    configureOrganizationsStory({
      profile: args.storedLogo
        ? {
            ...STORY_ORGANIZATION_PROFILE,
            logo: { kind: "upload", key: "organization-logos/org-story/crest-1.png" },
          }
        : STORY_ORGANIZATION_PROFILE,
      profileLoad: args.profileLoad,
      profileSave: args.profileSave,
      slugCheck: args.slugCheck,
      logo: args.logo,
    });
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity },
        mutations: { retry: false },
      },
    });
    const canAudit = args.canAudit ?? args.canEdit;
    const canMembers = args.canMembers ?? args.canEdit;
    const canPlan = args.canPlan ?? args.canEdit;
    queryClient.setQueryData(
      effectiveAccessQueryKey({ organizationId: ORG }, [
        ORGANIZATION_PERMISSION.auditTrailRead,
        ORGANIZATION_PERMISSION.membershipsRead,
        BILLING_PERMISSION.read,
        ORGANIZATION_PERMISSION.update,
      ]),
      {
        actorId: "actor-story",
        scope: { organizationId: ORG },
        roles: [],
        permissions: [
          {
            permission: ORGANIZATION_PERMISSION.auditTrailRead,
            allowed: canAudit,
            decidedAt: "organization",
          },
          {
            permission: ORGANIZATION_PERMISSION.membershipsRead,
            allowed: canMembers,
            decidedAt: "organization",
          },
          {
            permission: BILLING_PERMISSION.read,
            allowed: canPlan,
            decidedAt: "organization",
          },
          {
            permission: ORGANIZATION_PERMISSION.update,
            allowed: args.canEdit,
            decidedAt: "organization",
          },
        ],
      },
    );
    return queryClient;
  }, [
    args.canAudit,
    args.canEdit,
    args.canMembers,
    args.canPlan,
    args.logo,
    args.portalPublished,
    args.profileLoad,
    args.profileSave,
    args.slugCheck,
    args.storedLogo,
  ]);
  const router = useMemo(() => {
    const root = createRootRoute({ component: Outlet });
    const settingsRoute = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/settings",
      component: () => <OrganizationSettingsPage organizationId={ORG} />,
    });
    const auditRoute = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/settings/audit",
      component: () => <p>Auditoría</p>,
    });
    const membersRoute = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/settings/members",
      component: () => <p>Miembros y roles</p>,
    });
    const planRoute = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/settings/plan",
      component: () => <p>Plan y uso</p>,
    });
    const portalRoute = createRoute({
      getParentRoute: () => root,
      path: "/$organizationSlug",
      component: () => <p>Portal público</p>,
    });
    return createRouter({
      routeTree: root.addChildren([
        settingsRoute,
        auditRoute,
        membersRoute,
        planRoute,
        portalRoute,
      ]),
      history: createMemoryHistory({ initialEntries: [`/orgs/${ORG}/settings`] }),
    });
  }, []);

  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale={args.locale} persistLocale={async () => undefined}>
        <LiveStatusRegion />
        <div {...applyStyles(styles.frame)}>
          <RouterProvider router={router} />
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Organizer/Organization/Settings",
  parameters: { layout: "fullscreen" },
  args: {
    locale: "es",
    canEdit: true,
    profileLoad: "success",
    profileSave: "success",
    slugCheck: "free",
    logo: "success",
    storedLogo: false,
  },
  argTypes: {
    locale: { control: "inline-radio", options: ["es", "en"] },
    canEdit: { control: "boolean" },
    profileLoad: { control: "select", options: ["success", "pending", "error"] },
    profileSave: {
      control: "select",
      options: ["success", "slugConflict", "pending", "error", "forbidden"],
    },
    slugCheck: { control: "select", options: ["free", "taken", "invalid", "failed"] },
    logo: { control: "select", options: ["success", "uploadFailed", "pending"] },
    storedLogo: { control: "boolean" },
  },
  render: (args) => <SettingsStoryShell key={JSON.stringify(args)} {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

/** Saved confirmations are toasts, rendered in the notifications region outside the canvas. */
function toastRegion() {
  return within(within(document.body).getByRole("region", { name: "Notificaciones" }));
}

const CREST = new File(
  [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  "crest.png",
  {
    type: "image/png",
  },
);

function fileInput(canvasElement: HTMLElement): HTMLInputElement {
  const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input not rendered");
  return input;
}

export const Playground: Story = {};

async function expectReadySpanishForm(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await expect(
    await canvas.findByRole("heading", { name: "Ajustes de la organización" }),
  ).toBeVisible();
  await expect(await canvas.findByLabelText("Dirección pública")).toHaveValue("liga-story");
  await expect(canvas.getByLabelText("Nombre de la organización")).toHaveValue("Liga Story");
  await expect(canvas.getByRole("button", { name: "Revisar cambios" })).toBeDisabled();
  await expect(canvas.getByRole("status")).toHaveTextContent("");
  await expect(
    canvasElement.querySelector("[data-slot='organization-settings-profile']"),
  ).not.toHaveAttribute("aria-busy", "true");
}

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expectReadySpanishForm(canvasElement);
  },
};

export const DefaultNarrow: Story = {
  name: "Con datos · 390",
  globals: { viewport: { value: "phone390", isRotated: false } },
  parameters: mobileViewport,
  play: async ({ canvasElement }) => {
    await expect(window.matchMedia("(min-width: 40rem)").matches).toBe(false);
    await expectReadySpanishForm(canvasElement);
  },
};

export const English: Story = {
  args: { locale: "en" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Organization settings" }),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Review changes" })).toBeDisabled();
    await expect(canvas.getByRole("status")).toHaveTextContent("");
  },
};

async function expectLoadingSkeleton(canvasElement: HTMLElement, label: string) {
  const canvas = within(canvasElement);
  await expect(canvas.getByRole("main")).not.toHaveAttribute("aria-busy", "true");
  const profile = canvasElement.querySelector("[data-slot='organization-settings-profile']");
  await expect(profile).toHaveAttribute("aria-busy", "true");
  const status = canvas.getByRole("status");
  await waitFor(() => expect(status).toHaveTextContent(label));
  await expect(status.closest("[aria-busy='true']")).toBeNull();
  await expect(
    canvasElement.querySelector("[data-slot='organization-settings-form-skeleton']"),
  ).not.toBeNull();
  await expect(canvasElement.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(0);
  await expect(canvas.queryByLabelText("Nombre de la organización")).toBeNull();
  await expect(canvas.queryByLabelText("Organization name")).toBeNull();
  await expect(canvas.queryByLabelText("Dirección pública")).toBeNull();
  await expect(canvas.queryByRole("button", { name: "Revisar cambios" })).toBeNull();
  await expect(canvas.queryByRole("button", { name: "Review changes" })).toBeNull();
  await userEvent.tab();
  await expect(canvasElement.querySelector("[data-slot='skeleton']:focus")).toBeNull();
}

export const Loading: Story = {
  name: "Cargando",
  args: { profileLoad: "pending" },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("heading", { name: "Ajustes de la organización" }),
    ).toBeVisible();
    await expectLoadingSkeleton(canvasElement, "Cargando perfil…");
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando · 390",
  args: { profileLoad: "pending" },
  globals: { viewport: { value: "phone390", isRotated: false } },
  parameters: mobileViewport,
  play: async ({ canvasElement }) => {
    await expect(window.matchMedia("(min-width: 40rem)").matches).toBe(false);
    await expectLoadingSkeleton(canvasElement, "Cargando perfil…");
  },
};

export const LoadingEnglish: Story = {
  name: "Loading · EN",
  args: { locale: "en", profileLoad: "pending" },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("heading", { name: "Organization settings" }),
    ).toBeVisible();
    await expectLoadingSkeleton(canvasElement, "Loading profile…");
  },
};

export const LoadFailed: Story = {
  args: { profileLoad: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("No pudimos cargar el perfil de la organización."),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent("");
    await expect(
      canvasElement.querySelector("[data-slot='organization-settings-profile']"),
    ).not.toHaveAttribute("aria-busy", "true");
  },
};

export const ReadOnly: Story = {
  args: { canEdit: false, canMembers: true, canPlan: false, canAudit: false },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Solo quien organiza puede cambiar estos datos."),
    ).toBeVisible();
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvasElement.querySelector("[data-slot='meta-list']")).not.toBeNull();
    await expect(await canvas.findByRole("link", { name: "Abrir portal" })).toHaveAttribute(
      "href",
      "/liga-story",
    );
    await expect(canvas.getByRole("link", { name: "Miembros y roles" })).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Plan y uso" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Auditoría" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Revisar cambios" })).toBeNull();
  },
};

export const ReadOnlyNarrow: Story = {
  name: "Solo lectura · 390",
  args: { canEdit: false, canMembers: false, canPlan: false, canAudit: false },
  globals: { viewport: { value: "phone390", isRotated: false } },
  parameters: { ...mobileViewport, a11y: { test: "error" } },
};

export const SlugLivePreviewVsSavedPortal: Story = {
  name: "Dirección editada y portal guardado",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const slug = await canvas.findByLabelText("Dirección pública");
    await userEvent.clear(slug);
    await userEvent.type(slug, "nueva-liga");
    await expect(
      canvasElement.querySelector("[data-slot='organization-slug-preview']"),
    ).toHaveTextContent("/nueva-liga");
    await expect(await canvas.findByRole("link", { name: "Abrir portal" })).toHaveAttribute(
      "href",
      "/liga-story",
    );
  },
};

export const UnpublishedPortalDraftOnly: Story = {
  name: "Portal sin publicar (solo borradores)",
  args: { portalPublished: false },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No publicado")).toBeVisible();
    await expect(
      canvas.getByText("El portal público se activa en cuanto publiques al menos una competición."),
    ).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Abrir portal" })).toBeNull();
  },
};

async function confirmChanges(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByRole("button", { name: "Revisar cambios" }));
  const dialog = await within(document.body).findByRole("dialog", { name: "Revisar cambios" });
  await userEvent.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));
}

export const ReviewNarrow: Story = {
  name: "Revisar cambios · 390",
  globals: { viewport: { value: "phone390", isRotated: false } },
  parameters: { ...mobileViewport, a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const address = await canvas.findByLabelText("Dirección pública");
    await userEvent.type(address, "-fc");
    await userEvent.click(canvas.getByRole("button", { name: "Revisar cambios" }));
    const dialog = within(
      await within(document.body).findByRole("dialog", { name: "Revisar cambios" }),
    );
    await waitFor(() => expect(dialog.getByText("/liga-story")).toBeVisible());
    await expect(dialog.getByText("/liga-story-fc")).toBeVisible();
    await expect(dialog.queryByText("Zona horaria")).toBeNull();
    await expect(dialog.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  },
};

export const SaveChanges: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = await canvas.findByLabelText("Nombre de la organización");
    await userEvent.clear(name);
    await userEvent.type(name, "Liga del Norte");
    await confirmChanges(canvasElement);
    await waitFor(() => expect(toastRegion().getByText("Cambios guardados.")).toBeVisible());
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Revisar cambios" })).toBeDisabled(),
    );
  },
};

export const SlugTaken: Story = {
  args: { slugCheck: "taken" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const slug = await canvas.findByLabelText("Dirección pública");
    await userEvent.clear(slug);
    await userEvent.type(slug, "liga-sur");
    await userEvent.click(canvas.getByRole("button", { name: "Revisar cambios" }));
    await expect(await canvas.findByText("Esa dirección ya está en uso.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Usar «liga-sur-2»" }));
    await confirmChanges(canvasElement);
    await waitFor(() => expect(toastRegion().getByText("Cambios guardados.")).toBeVisible());
  },
};

export const SlugConflictOnSave: Story = {
  args: { profileSave: "slugConflict" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const slug = await canvas.findByLabelText("Dirección pública");
    await userEvent.clear(slug);
    await userEvent.type(slug, "liga-sur");
    await confirmChanges(canvasElement);
    await expect(await canvas.findByText("Esa dirección ya está en uso.")).toBeVisible();
    await expect(toastRegion().queryByText("Cambios guardados.")).toBeNull();
  },
};

export const SaveFailed: Story = {
  args: { profileSave: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = await canvas.findByLabelText("Nombre de la organización");
    await userEvent.type(name, " 2");
    await confirmChanges(canvasElement);
    await expect(
      await canvas.findByText("No pudimos guardar los cambios. Inténtalo de nuevo."),
    ).toBeVisible();
  },
};

export const UploadLogo: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByLabelText("Dirección pública");
    await userEvent.upload(fileInput(canvasElement), CREST);
    await confirmChanges(canvasElement);
    await waitFor(() => expect(toastRegion().getByText("Cambios guardados.")).toBeVisible());
  },
};

export const UploadLogoFailed: Story = {
  args: { logo: "uploadFailed" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByLabelText("Dirección pública");
    await userEvent.upload(fileInput(canvasElement), CREST);
    await confirmChanges(canvasElement);
    await expect(
      await canvas.findByText("No pudimos actualizar el escudo. Inténtalo de nuevo."),
    ).toBeVisible();
  },
};

export const RemoveLogo: Story = {
  args: { storedLogo: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Quitar escudo" }));
    await confirmChanges(canvasElement);
    await waitFor(() => expect(toastRegion().getByText("Cambios guardados.")).toBeVisible());
    await waitFor(() => expect(canvas.queryByRole("button", { name: "Quitar escudo" })).toBeNull());
  },
};

export const UnsavedChangesPrompt: Story = {
  name: "Cambios sin guardar",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = await canvas.findByLabelText("Nombre de la organización");
    await userEvent.type(name, " 2");
    await userEvent.click(canvas.getByRole("link", { name: "Auditoría" }));
    const prompt = await within(document.body).findByRole("alertdialog", {
      name: "¿Descartar los cambios sin guardar?",
    });
    await waitFor(() => expect(prompt).toBeVisible());
    await userEvent.click(within(prompt).getByRole("button", { name: "Seguir editando" }));
    await waitFor(() => expect(within(document.body).queryByRole("alertdialog")).toBeNull());
    await expect(name).toHaveValue("Liga Story 2");
  },
};
