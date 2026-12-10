// @vitest-environment jsdom

import { QueryClient } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  OrganizationProfileDto,
  OrganizationSlugAvailabilityRequest,
  OrganizationSlugAvailabilityResponse,
  SetOrganizationLogoRequest,
  UpdateOrganizationProfileRequest,
} from "@futrob/api-contracts";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { futrobApiError } from "@futrob/sdk/testing";
import { AppToastProvider } from "@/shared/presentation/app-toast-provider.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { effectiveAccessQueryKey } from "@/shared/presentation/query/use-effective-permissions.ts";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { OrganizationSettingsForm } from "./organization-settings-form.tsx";
import { OrganizationSettingsPage } from "./organization-settings-page.tsx";

const mocks = vi.hoisted(() => ({
  getProfile: vi.fn<(organizationId: string) => Promise<OrganizationProfileDto>>(),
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

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
  mocks.checkSlug.mockResolvedValue({ available: true });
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
const slugField = () => screen.getByRole("textbox", { name: "Slug" });
const saveButton = () => screen.getByRole("button", { name: "Guardar cambios" });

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
    expect(saveButton()).toBeDisabled();

    fireEvent.change(nameField(), { target: { value: "Liga del Norte" } });
    expect(saveButton()).toBeEnabled();

    fireEvent.change(nameField(), { target: { value: "Liga Norte" } });
    expect(saveButton()).toBeDisabled();
  });

  it("sends only the fields that changed and confirms the save", async () => {
    mocks.updateProfile.mockResolvedValueOnce({ ...profile, name: "Liga del Norte" });
    renderForm();

    fireEvent.change(nameField(), { target: { value: "  Liga del Norte " } });
    fireEvent.click(saveButton());

    expect(await screen.findByText("Cambios guardados.")).toBeVisible();
    expect(mocks.updateProfile).toHaveBeenCalledWith("org-1", { name: "Liga del Norte" });
    expect(mocks.checkSlug).not.toHaveBeenCalled();
    expect(saveButton()).toBeDisabled();
  });

  it("checks a changed slug against the organization itself and saves when it is free", async () => {
    mocks.updateProfile.mockResolvedValueOnce({ ...profile, slug: "norte-fc" });
    renderForm();

    fireEvent.change(slugField(), { target: { value: "Norte-FC" } });
    fireEvent.click(saveButton());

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
    fireEvent.click(saveButton());

    expect(await screen.findByText("Ese slug ya está en uso.")).toBeVisible();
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
    fireEvent.click(saveButton());

    expect(await screen.findByText("Ese slug ya está en uso.")).toBeVisible();
    expect(nameField()).toHaveValue("Liga del Norte");
    expect(screen.queryByText("Cambios guardados.")).toBeNull();
  });

  it("shows a name conflict on the name field", async () => {
    mocks.updateProfile.mockRejectedValueOnce(clientError("organizations.name_conflict"));
    renderForm();

    fireEvent.change(nameField(), { target: { value: "Liga Sur" } });
    fireEvent.click(saveButton());

    expect(await screen.findByText("Ese nombre ya está en uso. Elige otro.")).toBeVisible();
    await waitFor(() => expect(nameField()).toHaveFocus());
  });

  it("rejects an empty name without calling the API", async () => {
    renderForm();

    fireEvent.change(nameField(), { target: { value: "   " } });
    fireEvent.click(saveButton());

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
    fireEvent.click(saveButton());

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
    fireEvent.click(saveButton());

    expect(
      await screen.findByText(
        "Guardamos los cambios, pero no pudimos subir el escudo. Inténtalo nuevamente.",
      ),
    ).toBeVisible();
    expect(mocks.updateProfile).toHaveBeenCalledWith("org-1", { name: "Liga del Norte" });
    expect(mocks.setLogo).not.toHaveBeenCalled();
    expect(screen.queryByText("Cambios guardados.")).toBeNull();
    expect(saveButton()).toBeEnabled();
  });

  it("removes a stored logo by going back to the monogram without uploading anything", async () => {
    mocks.setLogo.mockResolvedValueOnce(profile);
    renderForm(withCrest);

    fireEvent.click(screen.getByRole("button", { name: "Quitar escudo" }));
    fireEvent.click(saveButton());

    expect(await screen.findByText("Cambios guardados.")).toBeVisible();
    expect(mocks.setLogo).toHaveBeenCalledWith("org-1", { logo: { kind: "monogram" } });
    expect(mocks.uploadLogo).not.toHaveBeenCalled();
  });

  it("does not offer to remove a logo the organization does not have", () => {
    renderForm();

    expect(screen.queryByRole("button", { name: "Quitar escudo" })).toBeNull();
    expect(screen.getByRole("button", { name: "Subir escudo" })).toBeVisible();
  });

  it("is read-only without permission: fields disabled and no save button", () => {
    renderForm(profile, false);

    expect(nameField()).toBeDisabled();
    expect(slugField()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull();
    expect(screen.getByRole("button", { name: "Subir escudo" })).toBeDisabled();
  });
});

function seedPageCapabilities(
  client: QueryClient,
  organizationId: string,
  canEdit = true,
  canAudit = false,
) {
  client.setQueryData(
    effectiveAccessQueryKey({ organizationId }, [
      ORGANIZATION_PERMISSION.auditTrailRead,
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
          permission: ORGANIZATION_PERMISSION.update,
          allowed: canEdit,
          decidedAt: "organization",
        },
      ],
    },
  );
}

function createPageQueryClient(organizationId: string, canEdit = true, canAudit = false) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  seedPageCapabilities(client, organizationId, canEdit, canAudit);
  return client;
}

function renderSettingsPage(router: ReturnType<typeof settingsRouter>) {
  const client = createPageQueryClient(profile.organizationId, true, true);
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
  return createRouter({
    routeTree: root.addChildren([settingsRoute, auditRoute]),
    history,
  });
}

describe("OrganizationSettingsPage", () => {
  it("announces loading once through the layout's live region, outside aria-busy, and clears it when the profile loads", async () => {
    let resolveProfile!: (value: OrganizationProfileDto) => void;
    mocks.getProfile.mockImplementationOnce(
      () =>
        new Promise<OrganizationProfileDto>((resolve) => {
          resolveProfile = resolve;
        }),
    );

    const client = createPageQueryClient(profile.organizationId);
    const { container } = render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <LiveStatusRegion />
        <AppToastProvider>
          <QueryTestProvider client={client}>
            <OrganizationSettingsPage organizationId={profile.organizationId} />
          </QueryTestProvider>
        </AppToastProvider>
      </I18nProvider>,
    );

    const status = screen.getByRole("status");
    const profileContainer = container.querySelector("[data-slot='organization-settings-profile']");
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
    seedPageCapabilities(client, "org-2", true, false);

    const renderPage = (organizationId: string, locale: Locale = "en") => (
      <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
        <LiveStatusRegion />
        <AppToastProvider>
          <QueryTestProvider client={client}>
            <OrganizationSettingsPage organizationId={organizationId} />
          </QueryTestProvider>
        </AppToastProvider>
      </I18nProvider>
    );

    const { container, rerender } = render(renderPage(profile.organizationId));

    expect(await screen.findByRole("textbox", { name: "Organization name" })).toHaveValue(
      "Liga Norte",
    );
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("");

    rerender(renderPage("org-2"));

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
    const client = createPageQueryClient(profile.organizationId, true, true);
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
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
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
    const client = createPageQueryClient(profile.organizationId, true, true);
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
    const client = createPageQueryClient(profile.organizationId, true, true);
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
    const router = createRouter({
      routeTree: root.addChildren([settingsRoute, auditRoute]),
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

    const auditLink = await screen.findByRole("link", { name: "Auditoría" });
    expect(auditLink).toHaveAttribute("href", `/orgs/${profile.organizationId}/settings/audit`);

    fireEvent.click(auditLink);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/orgs/${profile.organizationId}/settings/audit`),
    );
    expect(await screen.findByRole("heading", { name: "Historial de auditoría" })).toBeVisible();
  });
});
