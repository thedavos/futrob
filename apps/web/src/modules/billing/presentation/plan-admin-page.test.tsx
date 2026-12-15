// @vitest-environment jsdom
import { DisputeCenter } from "./dispute-center.tsx";

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { EffectiveAccessDto } from "@futrob/api-contracts";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PlanAdminRoute } from "./plan-admin-page.tsx";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children?: ReactNode }) => <a href="/org">{children}</a>,
}));

const access = (superuser: boolean): EffectiveAccessDto => ({
  actorId: "actor-1",
  scope: {},
  roles: [],
  permissions: [
    {
      permission: ORGANIZATION_PERMISSION.superusersManage,
      allowed: superuser,
      decidedAt: "platform",
    },
  ],
});

const queued = {
  requests: [
    {
      organizationId: "org-9",
      organizationName: "Liga Norte",
      planKey: "pro",
      requestedAt: "2026-11-09T10:00:00.000Z",
    },
  ],
};

const subscription = {
  planKey: "pro",
  state: { status: "active" },
  updatedAt: "2026-11-10T10:00:00.000Z",
};

function serve(input: {
  readonly superuser: boolean;
  readonly player?: () => Response;
  readonly queue?: () => Response | Promise<Response>;
  readonly assign?: (body: unknown) => Response;
}) {
  const fetch = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(request), "https://web.test");
    if (url.pathname === "/api/v1/authorization/effective-access") {
      return Response.json(access(input.superuser));
    }
    if (
      url.pathname === "/api/v1/billing/player-plus" &&
      input.player &&
      url.searchParams.get("actorId") === "player-2"
    )
      return input.player();
    if (url.pathname === "/api/v1/billing/plan-requests" && input.queue) return input.queue();
    if (url.pathname === "/api/v1/organizations/org-9/billing/plan" && input.assign) {
      return input.assign(JSON.parse(String(init?.body)));
    }
    return Response.json(
      { code: "api.not_found", messageKey: "errors.api.not_found" },
      { status: 404 },
    );
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function renderRoute() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale="es">
        <PlanAdminRoute />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("plan admin page", () => {
  it("requires explicit approval of the displayed evidence before a Stripe submission", async () => {
    const commands: string[] = [];
    vi.stubGlobal("fetch", async (request: RequestInfo | URL, init?: RequestInit) => {
      if (String(request).includes("effective-access")) return Response.json(access(true));
      const body = JSON.parse(String(init?.body));
      commands.push(body.action);
      if (body.action === "list")
        return Response.json({
          kind: "list",
          more: false,
          cases: [
            {
              provider: "stripe",
              externalId: "dp_1",
              amount: 900,
              currency: "USD",
              reason: "fraudulent",
              status: "open",
              reference: "in_1",
              recorded: "2026-12-01T00:00:00.000Z",
              deadline: null,
              submitted: false,
            },
          ],
        });
      if (body.action === "report")
        return Response.json({
          kind: "report",
          canSubmit: true,
          text: "Verified proof",
          digest: "a".repeat(64),
          recommendation: "review",
        });
      return Response.json({ kind: "saved" });
    });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="es">
          <DisputeCenter />
        </I18nProvider>
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole("button", { name: "Ver expediente" }));
    const button = await screen.findByRole("button", { name: "Enviar pruebas a Stripe" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(commands).not.toContain("submit");
    await user.click(screen.getByRole("checkbox", { name: /Revisé el expediente/ }));
    await user.click(button);
    await waitFor(() => expect(commands).toContain("submit"));
  });
  it("mirrors the admin layout while permissions load", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    renderRoute();

    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Comprobando permisos…");
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Asignar un plan" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Solicitudes pendientes" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Organización" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Asignar plan" })).toBeNull();
    expect(document.querySelector("[data-slot='table-container']")?.getAttribute("tabindex")).toBe(
      "-1",
    );
  });

  it("keeps the same status node announcing as the queue starts loading", async () => {
    serve({ superuser: true, queue: () => new Promise<Response>(() => undefined) });
    renderRoute();

    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Comprobando permisos…");
    await waitFor(() => expect(status.textContent).toBe("Cargando las solicitudes…"));
    expect(screen.getByRole("status")).toBe(status);
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Asignar un plan" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Solicitudes pendientes" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Plan pedido" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Asignar plan" })).toBeNull();
  });

  it("requires a fresh account lookup before editing a personal subscription", async () => {
    serve({
      superuser: true,
      queue: () => Response.json(queued),
      player: () =>
        Response.json({
          personal: false,
          state: { status: "trialing", trialEndsAt: "2026-01-01T12:00:00.000Z" },
          recentChanges: [],
        }),
    });
    const user = userEvent.setup();
    renderRoute();
    const id = await screen.findByLabelText("ID de cuenta de Futrob");
    await user.type(id, "player-2");
    expect(screen.queryByText("Guardar Player Plus")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Consultar cuenta" }));
    expect(await screen.findByText(/Prueba vencida/)).toBeTruthy();
    expect(screen.getByText("Guardar Player Plus")).toBeTruthy();
    await user.type(id, "0");
    expect(screen.queryByText("Guardar Player Plus")).toBeNull();
    expect(screen.queryByText(/Prueba vencida/)).toBeNull();
  });

  it("lists pending requests and assigns the requested plan with a reason", async () => {
    const assign = vi.fn(() => Response.json({ organizationId: "org-9", subscription }));
    serve({ superuser: true, queue: () => Response.json(queued), assign });
    const user = userEvent.setup();
    renderRoute();

    expect(await screen.findByText("Liga Norte")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Asignar Pro a Liga Norte" }));
    await user.type(screen.getByLabelText("Motivo"), "Transferencia recibida");
    await user.click(screen.getByRole("button", { name: "Asignar plan" }));

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith({
        planKey: "pro",
        state: { status: "active" },
        reason: "Transferencia recibida",
      }),
    );
    expect(await screen.findByText(/Asignamos el plan Pro a la organización org-9/)).toBeTruthy();
  });

  it("says so when the organization does not exist", async () => {
    serve({
      superuser: true,
      queue: () => Response.json({ requests: [] }),
      assign: () =>
        Response.json({ code: "organizations.not_found", messageKey: "x" }, { status: 404 }),
    });
    const user = userEvent.setup();
    renderRoute();

    expect(await screen.findByText("No hay solicitudes pendientes.")).toBeTruthy();
    await user.type(screen.getByLabelText("ID de la organización"), "org-9");
    await user.type(screen.getByLabelText("Motivo"), "Pago");
    await user.click(screen.getByRole("button", { name: "Asignar plan" }));

    expect(await screen.findByText("No encontramos esa organización.")).toBeTruthy();
  });

  it("denies everyone who is not a superuser without reading the queue", async () => {
    const fetch = serve({ superuser: false });
    renderRoute();

    expect(await screen.findByText("No tienes acceso a este panel")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Asignar plan" })).toBeNull();
    expect(fetch.mock.calls.some(([url]) => String(url).includes("plan-requests"))).toBe(false);
  });

  it("shows the denial when the product API refuses the queue", async () => {
    serve({
      superuser: true,
      queue: () => Response.json({ code: "billing.forbidden", messageKey: "x" }, { status: 403 }),
    });
    renderRoute();

    expect(await screen.findByText("No tienes acceso a este panel")).toBeTruthy();
  });
});
