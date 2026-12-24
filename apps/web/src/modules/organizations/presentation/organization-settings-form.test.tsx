// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  CompetitionDto,
  ListOrganizationCompetitionsResponse,
  OrganizationProfileDto,
  OrganizationSlugAvailabilityRequest,
  OrganizationSlugAvailabilityResponse,
  SetOrganizationLogoRequest,
  UpdateOrganizationProfileRequest,
} from "@futrob/api-contracts";
import { BILLING_PERMISSION } from "@futrob/billing";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { futrobApiError } from "@futrob/sdk/testing";
import { AppToastProvider } from "@/shared/presentation/app-toast-provider.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { effectiveAccessQueryKey } from "@/shared/presentation/query/use-effective-permissions.ts";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import {
  useChangeOrganizationLogoMutation,
  useOrganizationProfileQuery,
  useUpdateOrganizationProfileMutation,
} from "./organization-queries.ts";
import { OrganizationSettingsForm } from "./organization-settings-form.tsx";
import { OrganizationSettingsPage } from "./organization-settings-page.tsx";

const mocks = vi.hoisted(() => ({
  getProfile: vi.fn<(organizationId: string) => Promise<OrganizationProfileDto>>(),
  listCompetitions:
    vi.fn<(organizationId: string) => Promise<ListOrganizationCompetitionsResponse>>(),
  checkSlug:
    vi.fn<
      (input: OrganizationSlugAvailabilityRequest) => Promise<OrganizationSlugAvailabilityResponse>
    >(),
  updateProfile:
    vi.fn<
      (
        organizationId: string,
        input: UpdateOrganizationProfileRequest,
      ) => Promise<OrganizationProfileDto>
    >(),
  uploadLogo:
    vi.fn<(organizationId: string, uploadKey: string, file: File) => Promise<{ key: string }>>(),
  setLogo:
    vi.fn<
      (organizationId: string, input: SetOrganizationLogoRequest) => Promise<OrganizationProfileDto>
    >(),
}));

vi.mock("./organizations-browser-client.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./organizations-browser-client.ts")>();
  return {
    ...actual,
    organizationsBrowserClient: {
      ...actual.organizationsBrowserClient,
      getProfile: (organizationId: string) => mocks.getProfile(organizationId),
      checkSlugAvailability: (input: OrganizationSlugAvailabilityRequest) => mocks.checkSlug(input),
      updateProfile: (organizationId: string, input: UpdateOrganizationProfileRequest) =>
        mocks.updateProfile(organizationId, input),
      uploadLogo: (organizationId: string, uploadKey: string, file: File) =>
        mocks.uploadLogo(organizationId, uploadKey, file),
      setLogo: (organizationId: string, input: SetOrganizationLogoRequest) =>
        mocks.setLogo(organizationId, input),
    },
  };
});

vi.mock(
  "@/modules/competitions/presentation/competitions-browser-client.ts",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/modules/competitions/presentation/competitions-browser-client.ts")
      >();
    return {
      ...actual,
      listOrganizationCompetitions: (organizationId: string) =>
        mocks.listCompetitions(organizationId),
    };
  },
);

const profile: OrganizationProfileDto = {
  organizationId: "org-1",
  name: "Liga Norte",
  slug: "liga-norte",
  timeZone: "America/Lima",
  logo: { kind: "monogram" },
};

const withCrest: OrganizationProfileDto = {
  ...profile,
  logo: { kind: "upload", key: "organization-logos/org-1/crest-1.png" },
};

function competitionFixture(
  overrides: Pick<CompetitionDto, "id" | "status"> & Partial<CompetitionDto>,
): CompetitionDto {
  return {
    organizationId: "org-1",
    name: "Copa Norte",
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
    schedule: { startsOn: "2026-10-10", endsOn: null },
    cover: { kind: "preset", preset: "league" },
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

const publishedCompetition = competitionFixture({ id: "comp-pub", status: "published" });
const draftCompetition = competitionFixture({ id: "comp-draft", status: "draft" });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
  mocks.checkSlug.mockResolvedValue({ available: true });
  mocks.listCompetitions.mockResolvedValue({ competitions: [publishedCompetition] });
});

afterEach(() => {
  cleanup();
  for (const mock of Object.values(mocks)) mock.mockReset();
});

function renderForm(stored: OrganizationProfileDto = profile, canEdit = true) {
  return render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <AppToastProvider>
        <QueryTestProvider>
          <OrganizationSettingsForm canEdit={canEdit} profile={stored} />
        </QueryTestProvider>
      </AppToastProvider>
    </I18nProvider>,
  );
}

const nameField = () => screen.getByRole("textbox", { name: "Nombre de la organización" });
const slugField = () => screen.getByRole("textbox", { name: "Dirección pública" });
const reviewButton = () => screen.getByRole("button", { name: "Revisar cambios" });

async function confirmChanges() {
  fireEvent.click(reviewButton());
  const dialog = await screen.findByRole("dialog", { name: "Revisar cambios" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));
}

function pickFile(container: HTMLElement, file: File) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input not rendered");
  fireEvent.change(input, { target: { files: [file] } });
}

function clientError(code: string, status = 409) {
  return futrobApiError(status, code);
}

describe("OrganizationSettingsForm", () => {
  it("shows the stored profile and keeps saving disabled until something changes", () => {
    renderForm();

    expect(nameField()).toHaveValue("Liga Norte");
    expect(slugField()).toHaveValue("liga-norte");
    expect(reviewButton()).toBeDisabled();

    fireEvent.change(nameField(), { target: { value: "Liga del Norte" } });
    expect(reviewButton()).toBeEnabled();

    fireEvent.change(nameField(), { target: { value: "Liga Norte" } });
    expect(reviewButton()).toBeDisabled();
  });

  it("reviews just the edits, keeps them on return and discards them without writing", async () => {
    const { container } = renderForm();
    fireEvent.change(nameField(), { target: { value: "Liga nueva" } });
    fireEvent.change(slugField(), { target: { value: "nueva" } });
    pickFile(container, new File(["png"], "escudo.png", { type: "image/png" }));
    fireEvent.click(reviewButton());
    const dialog = within(await screen.findByRole("dialog", { name: "Revisar cambios" }));
    for (const text of [
      "Liga Norte",
      "Liga nueva",
      "/liga-norte",
      "/nueva",
      "Monograma automático",
      "escudo.png",
    ])
      expect(dialog.getByText(text)).toBeVisible();
    expect(dialog.queryByText("Zona horaria")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(nameField()).toHaveValue("Liga nueva");
    expect(slugField()).toHaveValue("nueva");
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(nameField()).toHaveValue(profile.name);
    expect(slugField()).toHaveValue(profile.slug);
    expect(screen.queryByRole("button", { name: "Quitar escudo" })).toBeNull();
    expect(reviewButton()).toBeDisabled();
    expect(mocks.updateProfile).not.toHaveBeenCalled();
    expect(mocks.uploadLogo).not.toHaveBeenCalled();
    expect(mocks.setLogo).not.toHaveBeenCalled();
  });

  it("sends only the fields that changed and confirms the save", async () => {
    mocks.updateProfile.mockResolvedValueOnce({ ...profile, name: "Liga del Norte" });
    renderForm();

    fireEvent.change(nameField(), { target: { value: "  Liga del Norte " } });
    await confirmChanges();

    expect(await screen.findByText("Cambios guardados.")).toBeVisible();
    expect(mocks.updateProfile).toHaveBeenCalledWith("org-1", { name: "Liga del Norte" });
    expect(mocks.checkSlug).not.toHaveBeenCalled();
    expect(reviewButton()).toBeDisabled();
  });

  it("checks a changed slug against the organization itself and saves when it is free", async () => {
    mocks.updateProfile.mockResolvedValueOnce({ ...profile, slug: "norte-fc" });
    renderForm();

    fireEvent.change(slugField(), { target: { value: "Norte-FC" } });
    await confirmChanges();

    await waitFor(() =>
      expect(mocks.updateProfile).toHaveBeenCalledWith("org-1", { slug: "norte-fc" }),
    );
    expect(mocks.checkSlug).toHaveBeenCalledWith({ slug: "norte-fc", organizationId: "org-1" });
  });

  it("refuses a taken slug with a suggestion and saves nothing", async () => {
    mocks.checkSlug.mockResolvedValueOnce({
      available: false,
      reason: "taken",
      suggestion: "liga-sur-2",
    });
    renderForm();

    fireEvent.change(slugField(), { target: { value: "liga-sur" } });
    fireEvent.change(nameField(), { target: { value: "Liga del Norte" } });
    fireEvent.click(reviewButton());

    expect(await screen.findByText("Esa dirección ya está en uso.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Usar «liga-sur-2»" })).toBeVisible();
    expect(mocks.updateProfile).not.toHaveBeenCalled();
    await waitFor(() => expect(slugField()).toHaveFocus());
    expect(nameField()).toHaveValue("Liga del Norte");
  });

  it("shows a slug conflict raised by the server on the slug field and keeps the other edits", async () => {
    mocks.updateProfile.mockRejectedValueOnce(clientError("organizations.slug_conflict"));
    renderForm();

    fireEvent.change(slugField(), { target: { value: "liga-sur" } });
    fireEvent.change(nameField(), { target: { value: "Liga del Norte" } });
    await confirmChanges();

    expect(await screen.findByText("Esa dirección ya está en uso.")).toBeVisible();
    expect(nameField()).toHaveValue("Liga del Norte");
    expect(screen.queryByText("Cambios guardados.")).toBeNull();
  });

  it("shows a name conflict on the name field", async () => {
    mocks.updateProfile.mockRejectedValueOnce(clientError("organizations.name_conflict"));
    renderForm();

    fireEvent.change(nameField(), { target: { value: "Liga Sur" } });
    await confirmChanges();

    expect(await screen.findByText("Ese nombre ya está en uso. Elige otro.")).toBeVisible();
    await waitFor(() => expect(nameField()).toHaveFocus());
  });

  it("rejects an empty name without calling the API", async () => {
    renderForm();

    fireEvent.change(nameField(), { target: { value: "   " } });
    fireEvent.click(reviewButton());

    expect(await screen.findByText("Escribe el nombre de la organización.")).toBeVisible();
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it("uploads a new logo, registers it and confirms", async () => {
    mocks.uploadLogo.mockResolvedValueOnce({ key: "organization-logos/org-1/up-1.png" });
    mocks.setLogo.mockResolvedValueOnce({
      ...profile,
      logo: { kind: "upload", key: "organization-logos/org-1/up-1.png" },
    });
    const { container } = renderForm();
    const file = new File(["png"], "crest.png", { type: "image/png" });

    pickFile(container, file);
    await confirmChanges();

    expect(await screen.findByText("Cambios guardados.")).toBeVisible();
    expect(mocks.uploadLogo).toHaveBeenCalledWith("org-1", expect.any(String), file);
    expect(mocks.setLogo).toHaveBeenCalledWith("org-1", {
      logo: { kind: "upload", key: "organization-logos/org-1/up-1.png" },
    });
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it("saves the profile changes even when the logo upload fails, and says so", async () => {
    mocks.updateProfile.mockResolvedValueOnce({ ...profile, name: "Liga del Norte" });
    mocks.uploadLogo.mockRejectedValueOnce(clientError("media.upload_failed", 500));
    const { container } = renderForm();

    fireEvent.change(nameField(), { target: { value: "Liga del Norte" } });
    pickFile(container, new File(["png"], "crest.png", { type: "image/png" }));
    await confirmChanges();

    expect(
      await screen.findByText(
        "Guardamos los cambios, pero no pudimos subir el escudo. Inténtalo de nuevo.",
      ),
    ).toBeVisible();
    expect(mocks.updateProfile).toHaveBeenCalledWith("org-1", { name: "Liga del Norte" });
    expect(mocks.setLogo).not.toHaveBeenCalled();
    expect(screen.queryByText("Cambios guardados.")).toBeNull();
    expect(reviewButton()).toBeEnabled();
    mocks.uploadLogo.mockResolvedValueOnce({ key: "organization-logos/org-1/up-1.png" });
    mocks.setLogo.mockResolvedValueOnce({ ...withCrest, name: "Liga del Norte" });
    await confirmChanges();
    expect(await screen.findByText("Cambios guardados.")).toBeVisible();
    expect(mocks.updateProfile).toHaveBeenCalledTimes(1);
    expect(mocks.uploadLogo).toHaveBeenCalledTimes(2);
  });

  it("removes a stored logo by going back to the monogram without uploading anything", async () => {
    mocks.setLogo.mockResolvedValueOnce(profile);
    renderForm(withCrest);

    fireEvent.click(screen.getByRole("button", { name: "Quitar escudo" }));
    await confirmChanges();

    expect(await screen.findByText("Cambios guardados.")).toBeVisible();
    expect(mocks.setLogo).toHaveBeenCalledWith("org-1", { logo: { kind: "monogram" } });
    expect(mocks.uploadLogo).not.toHaveBeenCalled();
  });

  it("does not offer to remove a logo the organization does not have", () => {
    renderForm();

    expect(screen.queryByRole("button", { name: "Quitar escudo" })).toBeNull();
    expect(screen.getByRole("button", { name: "Subir escudo" })).toBeVisible();
  });

  it("is read-only without permission: renders MetaList without disabled inputs or save button", () => {
    renderForm(profile, false);

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Revisar cambios" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Subir escudo" })).toBeNull();
    expect(document.querySelector("[data-slot='meta-list']")).not.toBeNull();
    expect(screen.getByText("Liga Norte")).toBeVisible();
    expect(screen.getByText("/liga-norte")).toBeVisible();
    expect(screen.getByText("Monograma automático")).toBeVisible();
  });
});

function seedPageCapabilities(
  client: QueryClient,
  organizationId: string,
  options: {
    readonly canEdit?: boolean;
    readonly canAudit?: boolean;
    readonly canMembers?: boolean;
    readonly canPlan?: boolean;
  } = {},
) {
  const { canEdit = true, canAudit = false, canMembers = false, canPlan = false } = options;
  client.setQueryData(
    effectiveAccessQueryKey({ organizationId }, [
      ORGANIZATION_PERMISSION.auditTrailRead,
      ORGANIZATION_PERMISSION.membershipsRead,
      BILLING_PERMISSION.read,
      ORGANIZATION_PERMISSION.update,
    ]),
    {
      actorId: "actor-1",
      scope: { organizationId },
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
          allowed: canEdit,
          decidedAt: "organization",
        },
      ],
    },
  );
}

function createPageQueryClient(
  organizationId: string,
  options: {
    readonly canEdit?: boolean;
    readonly canAudit?: boolean;
    readonly canMembers?: boolean;
    readonly canPlan?: boolean;
  } = {},
) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  seedPageCapabilities(client, organizationId, options);
  return client;
}

function renderSettingsPage(
  router: ReturnType<typeof settingsRouter>,
  client = createPageQueryClient(profile.organizationId, {
    canEdit: true,
    canAudit: true,
    canMembers: true,
    canPlan: true,
  }),
) {
  return render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <AppToastProvider>
        <QueryTestProvider client={client}>
          <RouterProvider router={router} />
        </QueryTestProvider>
      </AppToastProvider>
    </I18nProvider>,
  );
}

function settingsRouter(
  history = createMemoryHistory({
    initialEntries: [`/orgs/${profile.organizationId}/settings`],
  }),
) {
  const root = createRootRoute({ component: Outlet });
  const settingsRoute = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/settings",
    component: () => <OrganizationSettingsPage organizationId={profile.organizationId} />,
  });
  const auditRoute = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/settings/audit",
    component: () => <h1>Historial de auditoría</h1>,
  });
  const membersRoute = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/settings/members",
    component: () => <h1>Miembros y roles</h1>,
  });
  const planRoute = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/settings/plan",
    component: () => <h1>Plan y uso</h1>,
  });
  const portalRoute = createRoute({
    getParentRoute: () => root,
    path: "/$organizationSlug",
    component: () => <h1>Portal público</h1>,
  });
  return createRouter({
    routeTree: root.addChildren([settingsRoute, auditRoute, membersRoute, planRoute, portalRoute]),
    history,
  });
}

describe("organization profile writes", () => {
  it.each(["profile", "logo"] as const)(
    "keep the saved %s when a read started before the save answers late",
    async (kind) => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      let answerLate = (_stored: OrganizationProfileDto) => {};
      const lateRead = new Promise<OrganizationProfileDto>((resolve) => {
        answerLate = resolve;
      });
      const saved = kind === "logo" ? profile : { ...withCrest, name: "Liga Sur" };
      mocks.getProfile.mockResolvedValueOnce(withCrest).mockReturnValueOnce(lateRead);
      mocks.updateProfile.mockResolvedValue(saved);
      mocks.setLogo.mockResolvedValue(saved);
      const { result } = renderHook(
        () => ({
          stored: useOrganizationProfileQuery("org-1"),
          update: useUpdateOrganizationProfileMutation("org-1"),
          changeLogo: useChangeOrganizationLogoMutation("org-1"),
        }),
        {
          wrapper: ({ children }) => (
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
          ),
        },
      );
      await waitFor(() => expect(result.current.stored.data).toEqual(withCrest));

      const reread = client.refetchQueries({ queryKey: queryKeys.organizations.profile("org-1") });
      await act(async () => {
        if (kind === "logo") await result.current.changeLogo.mutateAsync(null);
        else await result.current.update.mutateAsync({ name: "Liga Sur" });
        answerLate(withCrest);
        await reread;
      });

      expect(mocks.getProfile).toHaveBeenCalledTimes(2);
      expect(client.getQueryData(queryKeys.organizations.profile("org-1"))).toEqual(saved);
    },
  );
});

describe("OrganizationSettingsPage", () => {
  it("offers a safe exit instead of retrying a forbidden profile or showing management links", async () => {
    mocks.getProfile.mockRejectedValueOnce(clientError("authorization.forbidden", 403));
    renderSettingsPage(settingsRouter());
    expect(await screen.findByText("No tienes acceso a esta página")).toBeVisible();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/player");
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Administración" })).toBeNull();
  });

  it("announces loading once through the layout's live region, outside aria-busy, and clears it when the profile loads", async () => {
    let resolveProfile!: (value: OrganizationProfileDto) => void;
    mocks.getProfile.mockImplementationOnce(
      () =>
        new Promise<OrganizationProfileDto>((resolve) => {
          resolveProfile = resolve;
        }),
    );

    const client = createPageQueryClient(profile.organizationId);
    const router = settingsRouter();
    const { container } = render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <LiveStatusRegion />
        <AppToastProvider>
          <QueryTestProvider client={client}>
            <RouterProvider router={router} />
          </QueryTestProvider>
        </AppToastProvider>
      </I18nProvider>,
    );

    const status = screen.getByRole("status");
    const profileContainer = await waitFor(() => {
      const node = container.querySelector("[data-slot='organization-settings-profile']");
      expect(node).not.toBeNull();
      return node;
    });
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(screen.getByRole("main")).not.toHaveAttribute("aria-busy", "true");
    expect(profileContainer).toHaveAttribute("aria-busy", "true");
    expect(
      container.querySelector("[data-slot='organization-settings-form-skeleton']"),
    ).not.toBeNull();

    await waitFor(() => expect(status).toHaveTextContent("Cargando perfil…"));
    expect(screen.getByRole("status")).toBe(status);
    expect(status.closest("[aria-busy='true']")).toBeNull();

    resolveProfile(profile);

    expect(await screen.findByRole("textbox", { name: "Nombre de la organización" })).toHaveValue(
      "Liga Norte",
    );
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent("");
    expect(profileContainer).not.toHaveAttribute("aria-busy", "true");
    expect(container.querySelector("[data-slot='organization-settings-form-skeleton']")).toBeNull();
  });

  it("updates the mounted status text when entering loading again in English", async () => {
    mocks.getProfile.mockResolvedValueOnce(profile);
    mocks.getProfile.mockImplementationOnce(() => new Promise(() => undefined));

    const client = createPageQueryClient(profile.organizationId);
    seedPageCapabilities(client, "org-2", { canEdit: true, canAudit: false });

    const root = createRootRoute({ component: Outlet });
    const settingsRoute = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/settings",
      component: function DynamicSettingsRoute() {
        const { orgId } = settingsRoute.useParams();
        return <OrganizationSettingsPage organizationId={orgId} />;
      },
    });
    const portalRoute = createRoute({
      getParentRoute: () => root,
      path: "/$organizationSlug",
      component: () => <h1>Portal público</h1>,
    });
    const router = createRouter({
      routeTree: root.addChildren([settingsRoute, portalRoute]),
      history: createMemoryHistory({
        initialEntries: [`/orgs/${profile.organizationId}/settings`],
      }),
    });

    const { container } = render(
      <I18nProvider initialLocale="en" persistLocale={async () => undefined}>
        <LiveStatusRegion />
        <AppToastProvider>
          <QueryTestProvider client={client}>
            <RouterProvider router={router} />
          </QueryTestProvider>
        </AppToastProvider>
      </I18nProvider>,
    );

    expect(await screen.findByRole("textbox", { name: "Organization name" })).toHaveValue(
      "Liga Norte",
    );
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("");

    seedPageCapabilities(client, "org-2", { canEdit: true, canAudit: true });
    await router.navigate({ to: "/orgs/$orgId/settings", params: { orgId: "org-2" } });

    await waitFor(() => expect(status).toHaveTextContent("Loading profile…"));
    expect(screen.getByRole("status")).toBe(status);
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(container.querySelector("[data-slot='organization-settings-profile']")).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });

  it("asks before leaving with unsaved edits and keeps them when the user stays", async () => {
    mocks.getProfile.mockResolvedValue(profile);
    const client = createPageQueryClient(profile.organizationId, {
      canEdit: true,
      canAudit: true,
    });
    const router = settingsRouter();
    render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <AppToastProvider>
          <QueryTestProvider client={client}>
            <RouterProvider router={router} />
          </QueryTestProvider>
        </AppToastProvider>
      </I18nProvider>,
    );

    const name = await screen.findByRole("textbox", { name: "Nombre de la organización" });
    fireEvent.change(name, { target: { value: "Liga del Norte" } });
    fireEvent.click(screen.getByRole("link", { name: "Auditoría" }));

    const prompt = await screen.findByRole("alertdialog", {
      name: "¿Descartar los cambios sin guardar?",
    });
    fireEvent.click(within(prompt).getByRole("button", { name: "Seguir editando" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(router.state.location.pathname).toBe(`/orgs/${profile.organizationId}/settings`);
    expect(screen.getByRole("textbox", { name: "Nombre de la organización" })).toHaveValue(
      "Liga del Norte",
    );
  });

  it("lets a saved form go without asking", async () => {
    mocks.getProfile.mockResolvedValue(profile);
    mocks.updateProfile.mockResolvedValueOnce({ ...profile, name: "Liga del Norte" });
    renderSettingsPage(settingsRouter());

    const name = await screen.findByRole("textbox", { name: "Nombre de la organización" });
    fireEvent.change(name, { target: { value: "Liga del Norte" } });
    await confirmChanges();
    expect(
      await within(screen.getByRole("region", { name: "Notificaciones" })).findByText(
        "Cambios guardados.",
      ),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("link", { name: "Auditoría" }));
    expect(await screen.findByRole("heading", { name: "Historial de auditoría" })).toBeVisible();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("leaves once the user discards the unsaved edits", async () => {
    mocks.getProfile.mockResolvedValue(profile);
    renderSettingsPage(settingsRouter());

    fireEvent.change(await screen.findByRole("textbox", { name: "Nombre de la organización" }), {
      target: { value: "Otra liga" },
    });
    fireEvent.click(screen.getByRole("link", { name: "Auditoría" }));
    const prompt = await screen.findByRole("alertdialog");
    fireEvent.click(within(prompt).getByRole("button", { name: "Descartar cambios" }));

    expect(await screen.findByRole("heading", { name: "Historial de auditoría" })).toBeVisible();
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it("arms the browser's reload prompt only while edits are unsaved", async () => {
    mocks.getProfile.mockResolvedValue(profile);
    window.history.replaceState(null, "", `/orgs/${profile.organizationId}/settings`);
    const client = createPageQueryClient(profile.organizationId, {
      canEdit: true,
      canAudit: true,
    });
    render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <AppToastProvider>
          <QueryTestProvider client={client}>
            <RouterProvider router={settingsRouter(createBrowserHistory())} />
          </QueryTestProvider>
        </AppToastProvider>
      </I18nProvider>,
    );
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    const name = await screen.findByRole("textbox", { name: "Nombre de la organización" });
    expect(unload()).toBe(false);

    fireEvent.change(name, { target: { value: "Liga del Norte" } });
    await waitFor(() => expect(unload()).toBe(true));

    fireEvent.change(name, { target: { value: "Liga Norte" } });
    await waitFor(() => expect(unload()).toBe(false));
  });

  it("navigates to the audit log via the SPA router without a full page reload", async () => {
    mocks.getProfile.mockResolvedValueOnce(profile);
    const client = createPageQueryClient(profile.organizationId, {
      canEdit: true,
      canAudit: true,
    });
    const router = settingsRouter();
    renderSettingsPage(router, client);

    const auditLink = await screen.findByRole("link", { name: "Auditoría" });
    expect(auditLink).toHaveAttribute("href", `/orgs/${profile.organizationId}/settings/audit`);

    fireEvent.click(auditLink);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/orgs/${profile.organizationId}/settings/audit`),
    );
    expect(await screen.findByRole("heading", { name: "Historial de auditoría" })).toBeVisible();
  });

  it("previews the edited slug live while keeping the portal link on the saved slug until saved, and updates after a refetch", async () => {
    mocks.getProfile.mockResolvedValueOnce(profile);
    mocks.updateProfile.mockResolvedValueOnce({ ...profile, slug: "norte-fc" });
    const client = createPageQueryClient(profile.organizationId, {
      canEdit: true,
      canAudit: true,
      canMembers: true,
      canPlan: true,
    });
    renderSettingsPage(settingsRouter(), client);

    const slug = await screen.findByRole("textbox", { name: "Dirección pública" });
    const portalLink = await screen.findByRole("link", { name: "Abrir portal" });
    expect(portalLink).toHaveAttribute("href", "/liga-norte");

    fireEvent.change(slug, { target: { value: "norte-fc" } });
    const slugPreview = document.querySelector("[data-slot='organization-slug-preview']");
    expect(slugPreview?.textContent).toContain("/norte-fc");
    // Portal CTA must keep the saved slug, not the unsaved draft.
    expect(portalLink).toHaveAttribute("href", "/liga-norte");
    expect(
      screen.getByText("El portal sigue mostrando la versión guardada en /liga-norte."),
    ).toBeVisible();

    await confirmChanges();
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Abrir portal" })).toHaveAttribute(
        "href",
        "/norte-fc",
      ),
    );

    // A later refetch (e.g. saved from another session) must update the portal link href.
    mocks.getProfile.mockResolvedValueOnce({ ...profile, slug: "norte-remoto" });
    await client.refetchQueries({
      queryKey: queryKeys.organizations.profile(profile.organizationId),
    });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Abrir portal" })).toHaveAttribute(
        "href",
        "/norte-remoto",
      ),
    );
  });

  it("hides the public portal link until at least one competition is public (ADR-0024)", async () => {
    mocks.getProfile.mockResolvedValue(profile);
    mocks.listCompetitions.mockResolvedValueOnce({ competitions: [draftCompetition] });
    renderSettingsPage(settingsRouter());

    expect(await screen.findByText("No publicado")).toBeVisible();
    expect(
      screen.getByText("El portal público se activa en cuanto publiques al menos una competición."),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: "Abrir portal" })).toBeNull();

    cleanup();
    mocks.listCompetitions.mockResolvedValueOnce({
      competitions: [draftCompetition, publishedCompetition],
    });
    renderSettingsPage(settingsRouter());

    expect(await screen.findByText("Publicado")).toBeVisible();
    expect(await screen.findByRole("link", { name: "Abrir portal" })).toHaveAttribute(
      "href",
      "/liga-norte",
    );
  });

  it("scopes the preview draft to its organization when navigating between organizations", async () => {
    const orgB: OrganizationProfileDto = {
      organizationId: "org-2",
      name: "Liga Sur",
      slug: "liga-sur",
      timeZone: "America/Bogota",
      logo: { kind: "monogram" },
    };
    mocks.getProfile.mockImplementation(async (id) => (id === "org-2" ? orgB : profile));
    mocks.updateProfile.mockResolvedValueOnce({
      ...profile,
      name: "Liga Norte Editada",
      slug: "norte-editada",
    });

    const client = createPageQueryClient(profile.organizationId, {
      canEdit: true,
      canAudit: true,
    });

    const root = createRootRoute({ component: Outlet });
    const settingsRoute = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/settings",
      component: function DynamicSettingsRoute() {
        const { orgId } = settingsRoute.useParams();
        return <OrganizationSettingsPage organizationId={orgId} />;
      },
    });
    const portalRoute = createRoute({
      getParentRoute: () => root,
      path: "/$organizationSlug",
      component: () => <h1>Portal público</h1>,
    });
    const router = createRouter({
      routeTree: root.addChildren([settingsRoute, portalRoute]),
      history: createMemoryHistory({
        initialEntries: [`/orgs/${profile.organizationId}/settings`],
      }),
    });

    render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <AppToastProvider>
          <QueryTestProvider client={client}>
            <RouterProvider router={router} />
          </QueryTestProvider>
        </AppToastProvider>
      </I18nProvider>,
    );

    const nameInput = await screen.findByRole("textbox", { name: "Nombre de la organización" });
    fireEvent.change(nameInput, { target: { value: "Liga Norte Editada" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Dirección pública" }), {
      target: { value: "norte-editada" },
    });
    await confirmChanges();
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Abrir portal" })).toHaveAttribute(
        "href",
        "/norte-editada",
      ),
    );

    seedPageCapabilities(client, "org-2", { canEdit: true, canAudit: true });
    await router.navigate({ to: "/orgs/$orgId/settings", params: { orgId: "org-2" } });

    expect(await screen.findByRole("textbox", { name: "Nombre de la organización" })).toHaveValue(
      "Liga Sur",
    );
    const previewCard = screen.getByRole("region", { name: "Vista previa pública" });
    expect(within(previewCard).getByText("Liga Sur")).toBeVisible();
    expect(within(previewCard).getByText("/liga-sur")).toBeVisible();
    expect(within(previewCard).queryByText("Liga Norte Editada")).toBeNull();
    expect(within(previewCard).getByRole("link", { name: "Abrir portal" })).toHaveAttribute(
      "href",
      "/liga-sur",
    );
  });

  it("gates each Administration link individually by its effective permission", async () => {
    mocks.getProfile.mockResolvedValue(profile);
    const partialClient = createPageQueryClient(profile.organizationId, {
      canEdit: true,
      canMembers: true,
      canPlan: false,
      canAudit: false,
    });
    renderSettingsPage(settingsRouter(), partialClient);

    expect(await screen.findByRole("link", { name: "Miembros y roles" })).toHaveAttribute(
      "href",
      `/orgs/${profile.organizationId}/settings/members`,
    );
    expect(screen.queryByRole("link", { name: "Plan y uso" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Auditoría" })).toBeNull();

    cleanup();
    const noneClient = createPageQueryClient(profile.organizationId, {
      canEdit: false,
      canMembers: false,
      canPlan: false,
      canAudit: false,
    });
    renderSettingsPage(settingsRouter(), noneClient);

    await screen.findByText("Solo quien organiza puede cambiar estos datos.");
    expect(screen.queryByRole("heading", { name: "Administración" })).toBeNull();
  });
});
