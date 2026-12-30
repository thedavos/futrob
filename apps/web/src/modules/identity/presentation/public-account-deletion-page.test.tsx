// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FutrobApiError } from "@futrob/sdk";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  PublicAccountDeletionPage,
  type PublicAccountDeletionClient,
} from "./public-account-deletion-page.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderPage(options: {
  readonly token: string | null;
  readonly client: PublicAccountDeletionClient;
  readonly locale?: "es" | "en";
}) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  const root = createRootRoute({ component: Outlet });
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => <div /> });
  const login = createRoute({
    getParentRoute: () => root,
    path: "/login",
    component: () => <div />,
  });
  const privacy = createRoute({
    getParentRoute: () => root,
    path: "/privacy",
    component: () => <div />,
  });
  const deleteRoute = createRoute({
    getParentRoute: () => root,
    path: "/account/delete",
    component: () => <PublicAccountDeletionPage token={options.token} client={options.client} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([home, login, privacy, deleteRoute]),
    history: createMemoryHistory({ initialEntries: ["/account/delete"] }),
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={options.locale ?? "es"}>
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("PublicAccountDeletionPage", () => {
  it("submits the email and displays the uniform anti-enumeration confirmation state", async () => {
    const user = userEvent.setup();
    const initiate = vi.fn(async () => ({ accepted: true as const }));
    const confirm = vi.fn();

    renderPage({ token: null, client: { initiate, confirm } });

    const input = await screen.findByLabelText("Correo de tu cuenta");
    await user.type(input, "  player@futrob.com  ");
    await user.click(screen.getByRole("button", { name: "Enviar enlace de verificación" }));

    expect(initiate).toHaveBeenCalledWith({ email: "player@futrob.com", locale: "es" });
    expect(await screen.findByRole("heading", { name: "Revisa tu correo" })).toBeTruthy();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Si existe una cuenta activa asociada a ese correo",
    );
  });

  it("shows rate-limit feedback with retry seconds when the BFF returns 429", async () => {
    const user = userEvent.setup();
    const initiate = vi.fn(async () => {
      throw new FutrobApiError({
        status: 429,
        body: {
          code: "api.rate_limited",
          messageKey: "errors.api.rate_limited",
          retryAfterSeconds: 120,
        },
      });
    });

    renderPage({ token: null, client: { initiate, confirm: vi.fn() }, locale: "en" });

    await user.type(await screen.findByLabelText("Account email"), "player@futrob.com");
    await user.click(screen.getByRole("button", { name: "Send verification link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Wait 120 seconds");
  });

  it("requires explicit confirmation on a token link before scheduling deletion", async () => {
    const user = userEvent.setup();
    const confirm = vi.fn(async () => ({
      deletion: {
        status: "scheduled" as const,
        requestedAt: "2026-11-10T09:00:00.000Z",
        scheduledFor: "2026-12-10T09:00:00.000Z",
      },
      blockers: [],
    }));

    renderPage({ token: "valid-token", client: { initiate: vi.fn(), confirm } });

    const button = await screen.findByRole("button", { name: "Confirmar eliminación de cuenta" });
    expect(screen.getByText(/seguirá cobrando/)).toBeVisible();
    expect(confirm).not.toHaveBeenCalled();

    await user.click(button);

    expect(confirm).toHaveBeenCalledWith("valid-token");
    expect(await screen.findByRole("heading", { name: "Eliminación programada" })).toBeTruthy();
  });

  it("renders invalid token and blocker states cleanly", async () => {
    const user = userEvent.setup();
    const confirmInvalid = vi.fn(async () => {
      throw new FutrobApiError({
        status: 404,
        body: {
          code: "identity.account_deletion_token_invalid",
          messageKey: "errors.identity.account_deletion_token_invalid",
        },
      });
    });

    renderPage({ token: "expired-token", client: { initiate: vi.fn(), confirm: confirmInvalid } });
    await user.click(
      await screen.findByRole("button", { name: "Confirmar eliminación de cuenta" }),
    );
    expect(await screen.findByRole("heading", { name: "Enlace no válido o vencido" })).toBeTruthy();

    cleanup();

    const confirmBlocked = vi.fn(async () => {
      throw new FutrobApiError({
        status: 409,
        body: {
          code: "identity.account_deletion_blocked",
          messageKey: "errors.identity.account_deletion_blocked",
          details: {
            blockers: [
              { kind: "sole-organizer", organizationId: "org-1", organizationName: "Liga Norte" },
            ],
          },
        },
      });
    });

    renderPage({ token: "blocked-token", client: { initiate: vi.fn(), confirm: confirmBlocked } });
    await user.click(
      await screen.findByRole("button", { name: "Confirmar eliminación de cuenta" }),
    );
    expect(await screen.findByText("Requisitos pendientes antes de eliminar")).toBeTruthy();
    expect(screen.getByText(/Liga Norte/)).toBeTruthy();
  });
});
