// @vitest-environment jsdom
import { groupCases, minorAmount } from "./dispute-queue.ts";
import { DisputeCenter } from "./dispute-center.tsx";

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { PlanAdminRoute } from "./plan-admin-page.tsx";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children?: ReactNode }) => <a href="/org">{children}</a>,
}));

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
  readonly player?: () => Response;
  readonly queue?: () => Response | Promise<Response>;
  readonly assign?: (body: unknown) => Response;
}) {
  const fetch = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(request), "https://web.test");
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
      <PresentationTestProvider initialLocale="es">
        <PlanAdminRoute />
      </PresentationTestProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("plan admin page", () => {
  it("prioritizes unanswered deadlines, including exactly 72 hours, independently of list order", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    const base = {
      provider: "stripe",
      amount: 100,
      currency: "USD",
      reference: "r",
      reason: "r",
      recorded: "2026-12-17T12:00:00Z",
      submitted: false,
      status: "open",
      deadline: "2026-12-21T12:00:00Z",
    } as const;
    const groups = groupCases(
      [
        { ...base, externalId: "edge" },
        { ...base, externalId: "past", deadline: "2026-12-18T12:00:00Z" },
        { ...base, externalId: "first", deadline: "2026-12-19T01:00:00Z" },
        { ...base, externalId: "none", deadline: null },
        { ...base, externalId: "sent", submitted: true },
        { ...base, externalId: "won", status: "won" },
        { ...base, externalId: "next", deadline: "2026-12-21T12:00:01Z" },
      ],
      now,
    );
    expect(groups.map((s) => [s.group, s.items.map((item) => item.externalId)])).toEqual([
      ["soon", ["first", "edge"]],
      ["later", ["next", "none"]],
      ["overdue", ["past"]],
      ["submitted", ["sent"]],
      ["finished", ["won"]],
    ]);
  });
  it("parses major amounts without rounding, truncation or ambiguous separators", () => {
    expect(["29,00", "0.29", "3.1", "19"].map(minorAmount)).toEqual([2900, 29, 310, 1900]);
    for (const bad of ["-1", "1e3", "1.999", "1,500.20", "", "9007199254740992"])
      expect(minorAmount(bad)).toBeUndefined();
  });
  it("requires explicit approval of the displayed evidence before a Stripe submission", async () => {
    const commands: string[] = [];
    vi.stubGlobal("fetch", async (_request: RequestInfo | URL, init?: RequestInit) => {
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
        <PresentationTestProvider initialLocale="es">
          <DisputeCenter />
        </PresentationTestProvider>
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole("button", { name: "Registrar caso" }));
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByText("Registro actualizado.")).toBeNull();
    await user.click(await screen.findByRole("button", { name: /Ver expediente.*dp_1/ }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Revisar envío" }));
    const button = await screen.findByRole("button", { name: "Enviar pruebas a Stripe" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(commands).not.toContain("submit");
    await user.click(screen.getByRole("checkbox", { name: /Revisé el expediente/ }));
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(commands).not.toContain("submit");
    await user.click(screen.getByRole("button", { name: "Revisar envío" }));
    expect(
      screen.getByRole("button", { name: "Enviar pruebas a Stripe" }).hasAttribute("disabled"),
    ).toBe(true);
    await user.click(screen.getByRole("checkbox", { name: /Revisé el expediente/ }));
    await user.click(screen.getByRole("button", { name: "Enviar pruebas a Stripe" }));
    await waitFor(() => expect(commands).toContain("submit"));
    expect(await screen.findByText("Registro actualizado.")).toBeTruthy();
  });
  it("announces the queue and mirrors its layout while it loads", () => {
    serve({ queue: () => new Promise<Response>(() => undefined) });
    renderRoute();

    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Cargando las solicitudes…");
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Solicitudes pendientes" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Asignar por ID" })).toBeNull();
  });

  it("requires a fresh account lookup before editing a personal subscription", async () => {
    serve({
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
    await user.click(await screen.findByRole("tab", { name: "Player Plus" }));
    const id = await screen.findByLabelText("ID de cuenta de Futrob");
    await user.type(id, "player-2");
    expect(screen.queryByText("Revisar activación")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Consultar cuenta" }));
    expect(await screen.findByText(/Prueba vencida/)).toBeTruthy();
    expect(screen.queryByText(/Prueba de 14 días/)).toBeNull();
    await user.type(screen.getByLabelText("Motivo del cambio de Player Plus"), "Pago");
    await user.click(screen.getByRole("button", { name: "Revisar activación" }));
    expect(screen.getByText("player-2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirmar cambio" })).toBeTruthy();
    await user.type(id, "0");
    expect(screen.queryByRole("button", { name: "Confirmar cambio" })).toBeNull();
    expect(screen.queryByText("Revisar activación")).toBeNull();
    expect(screen.queryByText(/Prueba vencida/)).toBeNull();
  });

  it("lists pending requests and assigns the requested plan with a reason", async () => {
    const assign = vi.fn(() => Response.json({ organizationId: "org-9", subscription }));
    serve({ queue: () => Response.json(queued), assign });
    const user = userEvent.setup();
    renderRoute();

    expect(await screen.findByText("Liga Norte")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Asignar Pro a Liga Norte" }));
    await user.type(screen.getByLabelText("Motivo"), "Transferencia recibida");
    await user.click(screen.getByRole("radio", { name: "Liga" }));
    await user.click(screen.getByRole("button", { name: "Revisar cambio" }));
    expect(screen.getByText(/la solicitud seguirá pendiente/)).toBeTruthy();
    expect(screen.getByText("Liga Norte · org-9")).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByDisplayValue("Transferencia recibida")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Pro" }));
    await user.click(screen.getByRole("button", { name: "Revisar cambio" }));
    await user.click(screen.getByRole("button", { name: "Confirmar asignación" }));

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith({
        planKey: "pro",
        state: { status: "active" },
        reason: "Transferencia recibida",
      }),
    );
    expect(await screen.findByText(/Asignamos el plan Pro a la organización org-9/)).toBeTruthy();
  });

  it("sends a personal cancellation only after reviewing the account and reason", async () => {
    const put = vi.fn();
    vi.stubGlobal("fetch", async (request: RequestInfo | URL, init?: RequestInit) => {
      if (String(request).includes("plan-requests")) return Response.json(queued);
      if (init?.method === "PUT") {
        put(JSON.parse(String(init.body)));
        return Response.json({ saved: true });
      }
      return Response.json({ personal: true, state: { status: "active" }, recentChanges: [] });
    });
    const user = userEvent.setup();
    renderRoute();
    await user.click(await screen.findByRole("tab", { name: "Player Plus" }));
    await user.type(screen.getByLabelText("ID de cuenta de Futrob"), "player-2");
    await user.click(screen.getByRole("button", { name: "Consultar cuenta" }));
    await user.type(await screen.findByLabelText("Motivo del cambio de Player Plus"), " Baja ");
    await user.click(screen.getByRole("button", { name: "Revisar cancelación" }));
    expect(put).not.toHaveBeenCalled();
    expect(screen.getByText("Baja")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Confirmar cambio" }));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith({
        actorId: "player-2",
        reason: "Baja",
        state: { status: "canceled" },
      }),
    );
  });

  it("says so when the organization does not exist", async () => {
    serve({
      queue: () => Response.json({ requests: [] }),
      assign: () =>
        Response.json({ code: "organizations.not_found", messageKey: "x" }, { status: 404 }),
    });
    const user = userEvent.setup();
    renderRoute();

    expect(await screen.findByText("No hay solicitudes pendientes.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Asignar por ID" }));
    await user.type(screen.getByLabelText("ID de la organización"), "org-9");
    await user.type(screen.getByLabelText("Motivo"), "Pago");
    await user.click(screen.getByRole("button", { name: "Revisar cambio" }));
    await user.click(screen.getByRole("button", { name: "Confirmar asignación" }));

    expect(await screen.findByText("No encontramos esa organización.")).toBeTruthy();
  });

  it("shows the denial when the product API refuses the queue", async () => {
    serve({
      queue: () => Response.json({ code: "billing.forbidden", messageKey: "x" }, { status: 403 }),
    });
    renderRoute();

    expect(await screen.findByText("No tienes acceso a este panel")).toBeTruthy();
  });
});
