// @vitest-environment jsdom

import { renderToString } from "react-dom/server";
import { BillingCountrySelect } from "./billing-country-select.tsx";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { EffectiveAccessDto } from "@futrob/api-contracts";
import { BILLING_PERMISSION } from "@futrob/billing";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { OrganizationPlanPageView, OrganizationPlanRoute } from "./organization-plan-page.tsx";
import {
  freePlanFixture,
  leagueEntitlementsFixture,
  proPlanFixture,
  publicPlansFixture,
} from "./organization-plan.fixtures.ts";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to.replace("$orgId", "org-1")} {...props}>
      {children}
    </a>
  ),
}));

const access = (allowed: boolean, canRequest: boolean): EffectiveAccessDto => ({
  actorId: "actor-1",
  scope: { organizationId: "org-1" },
  roles: [],
  permissions: [
    { permission: BILLING_PERMISSION.read, allowed, decidedAt: "organization" },
    { permission: BILLING_PERMISSION.plansRequest, allowed: canRequest, decidedAt: "organization" },
  ],
});

function serve(input: {
  readonly allowed: boolean;
  /** The organizer bundle carries the request capability; staff do not. */
  readonly canRequest?: boolean;
  readonly payments?: (body: unknown) => Response;
  readonly plan?: () => Response;
  readonly publicPlans?: () => Response | Promise<Response>;
  readonly planRequest?: (method: string, body: unknown) => Response;
}) {
  const fetch = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(request), "https://web.test");
    if (url.pathname === "/api/v1/authorization/effective-access") {
      return Response.json(access(input.allowed, input.canRequest ?? false));
    }
    if (url.pathname === "/api/v1/public/plans") {
      return input.publicPlans ? input.publicPlans() : Response.json({ plans: publicPlansFixture });
    }
    if (url.pathname === "/api/v1/organizations/org-1/billing/plan" && input.plan) {
      return input.plan();
    }
    if (url.pathname === "/api/v1/organizations/org-1/billing/payments") {
      return (
        input.payments?.(JSON.parse(String(init?.body))) ??
        Response.json({
          enabled: false,
          provider: null,
          publicKey: null,
          order: null,
          receipts: [],
        })
      );
    }
    if (url.pathname === "/api/v1/organizations/org-1/billing/plan-request" && input.planRequest) {
      return input.planRequest(
        init?.method ?? "GET",
        init?.body ? JSON.parse(String(init.body)) : null,
      );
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
        <OrganizationPlanRoute organizationId="org-1" />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("organization plan page", () => {
  it.each(["active", "past_due", "pending"])(
    "explains Paddle cancellation timing for %s before sending the command",
    async (phase) => {
      const user = userEvent.setup();
      const calls: unknown[] = [];
      serve({
        allowed: true,
        canRequest: true,
        plan: () => Response.json(proPlanFixture),
        payments: (body) => {
          calls.push(body);
          return Response.json({
            enabled: true,
            provider: "paddle",
            publicKey: null,
            receipts: [],
            order: {
              id: "ord_paid",
              plan: "pro",
              phase,
              ending: false,
              paidUntil: phase === "pending" ? null : "2026-11-01T00:00:00Z",
              canManage: false,
              canCancel: true,
              url: null,
            },
          });
        },
      });
      renderRoute();
      await screen.findByText("Pago mensual con Paddle");
      await user.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(
        screen.getByText(
          /compra pendiente.*renovación impaga.*de inmediato.*final del periodo pagado/,
        ),
      ).toBeTruthy();
      expect(calls).not.toContainEqual({ action: "cancel", orderId: "ord_paid" });
      await user.click(screen.getByRole("button", { name: "Confirmar cancelación" }));
      await waitFor(() => expect(calls).toContainEqual({ action: "cancel", orderId: "ord_paid" }));
    },
  );
  it("keeps the catalog read-only when payment status fails and restores manual requests after retry", async () => {
    const user = userEvent.setup();
    let available = false;
    serve({
      allowed: true,
      canRequest: true,
      plan: () => Response.json(freePlanFixture),
      payments: () =>
        available
          ? Response.json({
              enabled: false,
              provider: null,
              publicKey: null,
              order: null,
              receipts: [],
            })
          : Response.json({ code: "billing.payment_provider_unavailable" }, { status: 503 }),
    });
    renderRoute();
    expect(await screen.findByText(/No se pudo confirmar la operación/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Comparar planes" }));
    const dialog = await screen.findByRole("dialog", { name: "Comparar planes" });
    expect(await within(dialog).findByText("$9")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /Solicitar/ })).toBeNull();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    available = true;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("button", { name: "Comparar y solicitar plan" })).toBeTruthy();
  });
  it("offers checkout or manual requests according to the server country route", async () => {
    const user = userEvent.setup();
    serve({
      allowed: true,
      canRequest: true,
      plan: () => Response.json(freePlanFixture),
      payments: (body) =>
        Response.json({
          enabled: true,
          provider: JSON.stringify(body).includes('"PE"') ? "stripe" : null,
          publicKey: null,
          order: null,
          receipts: [],
        }),
    });
    renderRoute();
    const buy = await screen.findByRole("button", { name: /Contratar Pro/ });
    expect(buy.hasAttribute("disabled")).toBe(true);
    await user.click(screen.getByRole("checkbox", { name: /Acepto los términos/ }));
    expect(buy.hasAttribute("disabled")).toBe(false);
    expect(screen.queryByRole("button", { name: "Solicitar Pro" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Comparar planes" }));
    const comparison = await screen.findByRole("dialog", { name: "Comparar planes" });
    expect(await within(comparison).findByText("$9")).toBeTruthy();
    expect(within(comparison).queryByRole("button", { name: /Solicitar/ })).toBeNull();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("combobox", { name: /País de facturación/ }));
    await user.type(await screen.findByPlaceholderText("Buscar país"), "brasil");
    await user.click(screen.getByRole("option", { name: "Brasil" }));
    await user.click(await screen.findByRole("button", { name: "Comparar y solicitar plan" }));
    const manual = await screen.findByRole("dialog", { name: "Comparar planes" });
    expect(await within(manual).findByRole("button", { name: "Solicitar Pro" })).toBeTruthy();
  });
  it("reserves the plan layout while loading, keeps status outside aria-busy, and hides the provisional table", async () => {
    render(
      <I18nProvider initialLocale="es">
        <LiveStatusRegion />
        <OrganizationPlanPageView organizationId="org-1" state={{ kind: "loading" }} />
      </I18nProvider>,
    );

    const status = screen.getByRole("status");
    await waitFor(() => expect(status.textContent).toBe("Cargando el plan…"));
    expect(status.closest("[aria-busy='true']")).toBeNull();
    const busyGrid = document.querySelector("[aria-busy='true']");
    expect(busyGrid).not.toBeNull();
    expect(busyGrid?.contains(status)).toBe(false);
    expect(screen.getByRole("heading", { name: "Uso" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Plan actual" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Incluido en tu plan" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Cambios de plan" })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("columnheader")).toBeNull();
    expect(screen.queryByRole("button", { name: /Comparar/ })).toBeNull();
    expect(screen.queryByText("Todavía no hubo cambios de plan.")).toBeNull();
    expect(screen.queryByText("Gratis")).toBeNull();
    const tableContainer = document.querySelector("[data-slot='table-container']");
    expect(tableContainer?.getAttribute("tabindex")).toBe("-1");
    expect(tableContainer?.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("keeps the loading status mounted across ready transition and exposes the history table once loaded", async () => {
    const { rerender } = render(
      <I18nProvider initialLocale="es">
        <LiveStatusRegion />
        <OrganizationPlanPageView organizationId="org-1" state={{ kind: "loading" }} />
      </I18nProvider>,
    );

    const status = screen.getByRole("status");
    await waitFor(() => expect(status.textContent).toBe("Cargando el plan…"));
    expect(screen.queryByRole("table")).toBeNull();

    rerender(
      <I18nProvider initialLocale="es">
        <LiveStatusRegion />
        <OrganizationPlanPageView
          organizationId="org-1"
          state={{
            kind: "ready",
            plan: proPlanFixture,
            catalog: { kind: "ready", plans: publicPlansFixture },
          }}
        />
      </I18nProvider>,
    );

    expect(status.isConnected).toBe(true);
    expect(status.textContent).toBe("");
    expect(screen.queryByRole("status", { name: "Cargando el plan…" })).toBeNull();
    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Cambio" })).toBeTruthy();
    expect(within(table).getByRole("columnheader", { name: "Motivo" })).toBeTruthy();
    expect(within(table).getByRole("columnheader", { name: "Fecha" })).toBeTruthy();
    expect(within(table).getByText("Acuerdo comercial")).toBeTruthy();
    expect(document.querySelector("[data-slot='table-container']")?.getAttribute("tabindex")).toBe(
      "0",
    );
  });

  it("shows warning «Quedan N» at 80% near threshold and danger progress bar at 100% limit", async () => {
    serve({
      allowed: true,
      plan: () =>
        Response.json({
          ...freePlanFixture,
          usage: { activeCompetitions: 1, staffMembers: 1 },
          quotas: [{ ...freePlanFixture.quotas[0]!, used: 50 }],
        }),
    });
    renderRoute();

    expect(await screen.findByText("Gratis")).toBeTruthy();
    expect(screen.getByText("50 de 60")).toBeTruthy();
    expect(screen.getByText("Quedan 10")).toBeTruthy();
    expect(screen.getByText("1 de 1")).toBeTruthy();
    expect(screen.getByText(/Llegaste al límite de competiciones activas/)).toBeTruthy();

    const syncIndicator = screen
      .getByRole("progressbar", { name: "Sincronizaciones con EA este mes" })
      .querySelector("[data-slot='progress-indicator']");
    expect(syncIndicator?.getAttribute("data-tone")).toBe("warning");

    const compsIndicator = screen
      .getByRole("progressbar", { name: "Competiciones activas" })
      .querySelector("[data-slot='progress-indicator']");
    expect(compsIndicator?.getAttribute("data-tone")).toBe("danger");
  });

  it("compares the selected allowance against published plans and keeps the effective quota for the current plan", async () => {
    const user = userEvent.setup();
    serve({
      allowed: true,
      plan: () =>
        Response.json({
          ...proPlanFixture,
          quotas: [{ ...proPlanFixture.quotas[0]!, limit: 415 }],
        }),
    });
    renderRoute();
    const competitions = await screen.findByRole("button", { name: "Competiciones activas" });
    await user.click(competitions);
    const region = await screen.findByRole("region", { name: "Competiciones activas" });
    expect(await within(region).findByText("Sin límite")).toBeTruthy();
    expect(within(region).getByText("1")).toBeTruthy();
    expect(within(region).getByText("5")).toBeTruthy();
    const sync = screen.getByRole("button", { name: "Sincronizaciones con EA este mes" });
    await user.click(sync);
    expect(competitions.getAttribute("aria-expanded")).toBe("false");
    const comparison = within(
      screen.getByRole("region", { name: "Sincronizaciones con EA este mes" }),
    );
    expect(comparison.getByText("415")).toBeTruthy();
    expect(comparison.queryByText("600")).toBeNull();
    expect(comparison.getByText(/Uso justo/)).toBeTruthy();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("region", { name: "Sincronizaciones con EA este mes" })).toBeNull();
    expect(document.activeElement).toBe(sync);
  });

  it("keeps the usage visible and retries a failed public comparison in place", async () => {
    const user = userEvent.setup();
    let ready = false;
    serve({
      allowed: true,
      plan: () => Response.json(proPlanFixture),
      publicPlans: () =>
        ready
          ? Response.json({ plans: publicPlansFixture })
          : Response.json({ code: "api.unavailable" }, { status: 503 }),
    });
    renderRoute();
    await user.click(await screen.findByRole("button", { name: "Staff" }));
    const region = within(screen.getByRole("region", { name: "Staff" }));
    const retry = await region.findByRole("button", { name: "Reintentar" });
    expect(screen.getByText("3 de 10")).toBeTruthy();
    ready = true;
    await user.click(retry);
    expect(await region.findByText("Sin límite")).toBeTruthy();
    expect(region.getByText("10")).toBeTruthy();
    expect(region.getByText("2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /solicitar/i })).toBeNull();
  });

  it("shows unlimited allowances without meters and keeps monthly EA syncs metered", async () => {
    serve({
      allowed: true,
      plan: () =>
        Response.json({
          ...proPlanFixture,
          plan: publicPlansFixture[2],
          subscription: { ...proPlanFixture.subscription, planKey: "league" },
          quotas: [{ ...proPlanFixture.quotas[0]!, limit: 5000, fairUse: true }],
        }),
    });
    renderRoute();
    expect(await screen.findByText("2 · sin límite")).toBeTruthy();
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
    expect(
      screen.getByRole("progressbar", { name: "Sincronizaciones con EA este mes" }),
    ).toBeTruthy();
  });

  it("never reads the plan without billing.read", async () => {
    const fetch = serve({ allowed: false });
    renderRoute();

    expect(await screen.findByText("No puedes ver el plan")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Volver a la organización" }).getAttribute("href"),
    ).toBe("/orgs/org-1");
    expect(fetch.mock.calls.some(([request]) => String(request).includes("/billing/plan"))).toBe(
      false,
    );
  });

  it("compares plans in the adaptive overlay before sending a manual plan request", async () => {
    let pending: unknown = null;
    const planRequest = vi.fn((method: string, body: unknown) => {
      pending = {
        planKey: (body as { planKey: string }).planKey,
        requestedAt: "2026-10-29T12:00:00.000Z",
      };
      return Response.json({ organizationId: "org-1", request: pending });
    });
    serve({
      allowed: true,
      canRequest: true,
      plan: () => Response.json({ ...freePlanFixture, pendingRequest: pending }),
      planRequest,
    });
    const user = userEvent.setup();
    renderRoute();

    await user.click(await screen.findByRole("button", { name: "Comparar y solicitar plan" }));
    const dialog = await screen.findByRole("dialog", { name: "Comparar planes" });
    expect(within(dialog).getByText("$0")).toBeTruthy();
    expect(within(dialog).getByText("$9")).toBeTruthy();
    expect(within(dialog).getByText("$29")).toBeTruthy();

    await user.click(within(dialog).getByRole("button", { name: "Solicitar Pro" }));

    expect(planRequest).toHaveBeenCalledWith("PUT", { planKey: "pro" });
    expect(await screen.findByText(/Pediste el plan Pro/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar solicitud" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Comparar y solicitar plan" })).toBeNull();
  });

  it("lets the organizer withdraw an open request", async () => {
    let pending: unknown = { planKey: "league", requestedAt: "2026-10-29T12:00:00.000Z" };
    const planRequest = vi.fn(() => {
      pending = null;
      return new Response(null, { status: 204 });
    });
    serve({
      allowed: true,
      canRequest: true,
      plan: () => Response.json({ ...freePlanFixture, pendingRequest: pending }),
      planRequest,
    });
    const user = userEvent.setup();
    renderRoute();

    await user.click(await screen.findByRole("button", { name: "Cancelar solicitud" }));

    expect(planRequest).toHaveBeenCalledWith("DELETE", null);
    expect(await screen.findByRole("button", { name: "Comparar y solicitar plan" })).toBeTruthy();
    expect(screen.queryByText(/Pediste el plan/)).toBeNull();
  });

  it("offers read-only plan comparison to staff without request actions", async () => {
    serve({ allowed: true, canRequest: false, plan: () => Response.json(freePlanFixture) });
    const user = userEvent.setup();
    renderRoute();

    expect(await screen.findByText("Gratis")).toBeTruthy();
    expect(screen.getByText(/Solo el organizador puede pedir un cambio de plan/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Comparar planes" }));
    const dialog = await screen.findByRole("dialog", { name: "Comparar planes" });
    expect(within(dialog).queryByRole("button", { name: /Solicitar/ })).toBeNull();
  });

  it("says so when the request fails and keeps the options inside the overlay", async () => {
    serve({
      allowed: true,
      canRequest: true,
      plan: () => Response.json(freePlanFixture),
      planRequest: () =>
        Response.json(
          { code: "billing.forbidden", messageKey: "errors.billing.forbidden" },
          { status: 403 },
        ),
    });
    const user = userEvent.setup();
    renderRoute();

    await user.click(await screen.findByRole("button", { name: "Comparar y solicitar plan" }));
    const dialog = await screen.findByRole("dialog", { name: "Comparar planes" });
    await user.click(within(dialog).getByRole("button", { name: "Solicitar Pro" }));

    await waitFor(() =>
      expect(within(dialog).getByText(/No pudimos registrar tu solicitud/)).toBeTruthy(),
    );
    expect(within(dialog).getByRole("button", { name: "Solicitar Pro" })).toBeTruthy();
  });

  it("keeps an open request visible and withdrawable on the top plan", async () => {
    let pending: unknown = { planKey: "pro", requestedAt: "2026-10-29T12:00:00.000Z" };
    const planRequest = vi.fn(() => {
      pending = null;
      return new Response(null, { status: 204 });
    });
    serve({
      allowed: true,
      canRequest: true,
      plan: () =>
        Response.json({
          ...freePlanFixture,
          plan: { ...freePlanFixture.plan, key: "league" },
          pendingRequest: pending,
        }),
      planRequest,
    });
    const user = userEvent.setup();
    renderRoute();

    expect(await screen.findByText(/Pediste el plan Pro/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancelar solicitud" }));

    expect(planRequest).toHaveBeenCalledWith("DELETE", null);
    await waitFor(() => expect(screen.queryByText(/Pediste el plan/)).toBeNull());
    expect(screen.queryByRole("button", { name: "Cancelar solicitud" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Comparar y solicitar plan" })).toBeNull();
    expect(screen.getByText("Tienes el plan más completo.")).toBeTruthy();
  });

  it("waits for the public plan catalog before enabling plan requests inside the compare dialog", async () => {
    let resolveCatalog!: (response: Response) => void;
    let pending: unknown = null;
    const planRequest = vi.fn((_method: string, body: unknown) => {
      pending = {
        planKey: (body as { planKey: string }).planKey,
        requestedAt: "2026-10-29T12:00:00.000Z",
      };
      return Response.json({ organizationId: "org-1", request: pending });
    });
    serve({
      allowed: true,
      canRequest: true,
      plan: () => Response.json({ ...freePlanFixture, pendingRequest: pending }),
      publicPlans: () =>
        new Promise<Response>((resolve) => {
          resolveCatalog = resolve;
        }),
      planRequest,
    });
    const user = userEvent.setup();
    renderRoute();

    await user.click(await screen.findByRole("button", { name: "Comparar y solicitar plan" }));
    const dialog = await screen.findByRole("dialog", { name: "Comparar planes" });

    expect(within(dialog).getByText("Cargando planes y cupos…")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /Solicitar/ })).toBeNull();
    expect(planRequest).not.toHaveBeenCalled();

    resolveCatalog(Response.json({ plans: publicPlansFixture }));

    const requestPro = await within(dialog).findByRole("button", { name: "Solicitar Pro" });
    expect(within(dialog).getByText("$0")).toBeTruthy();
    expect(within(dialog).getByText("$9")).toBeTruthy();
    expect(within(dialog).getByText("$29")).toBeTruthy();

    await user.click(requestPro);
    expect(planRequest).toHaveBeenCalledWith("PUT", { planKey: "pro" });
  });

  it("shows a retry alert when the catalog fails without enabling requests, and retries cleanly", async () => {
    let catalogAttempts = 0;
    serve({
      allowed: true,
      canRequest: true,
      plan: () => Response.json(freePlanFixture),
      publicPlans: () => {
        catalogAttempts += 1;
        return catalogAttempts === 1
          ? Response.json({ code: "api.unavailable" }, { status: 503 })
          : Response.json({ plans: publicPlansFixture });
      },
    });
    const user = userEvent.setup();
    renderRoute();

    await user.click(await screen.findByRole("button", { name: "Comparar y solicitar plan" }));
    const dialog = await screen.findByRole("dialog", { name: "Comparar planes" });

    expect(
      await within(dialog).findByText(/No pudimos cargar la comparativa de planes/),
    ).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /Solicitar/ })).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Reintentar" }));
    expect(await within(dialog).findByRole("button", { name: "Solicitar Pro" })).toBeTruthy();
    expect(within(dialog).getByText("$9")).toBeTruthy();
  });

  it("keeps withdrawing an open request available even when the public catalog fails", async () => {
    let pending: unknown = { planKey: "pro", requestedAt: "2026-10-29T12:00:00.000Z" };
    const planRequest = vi.fn(() => {
      pending = null;
      return new Response(null, { status: 204 });
    });
    serve({
      allowed: true,
      canRequest: true,
      plan: () => Response.json({ ...freePlanFixture, pendingRequest: pending }),
      publicPlans: () => Response.json({ code: "api.unavailable" }, { status: 503 }),
      planRequest,
    });
    const user = userEvent.setup();
    renderRoute();

    await user.click(await screen.findByRole("button", { name: "Comparar planes" }));
    const dialog = await screen.findByRole("dialog", { name: "Comparar planes" });
    expect(
      await within(dialog).findByText(/No pudimos cargar la comparativa de planes/),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Cancelar solicitud" }));

    expect(planRequest).toHaveBeenCalledWith("DELETE", null);
  });

  it("groups delivered features separately from coming soon and omits announcements", () => {
    render(
      <I18nProvider initialLocale="es">
        <OrganizationPlanPageView
          organizationId="org-1"
          state={{
            kind: "ready",
            plan: {
              ...proPlanFixture,
              plan: { key: "league", version: 1, entitlements: leagueEntitlementsFixture },
            },
            catalog: { kind: "ready", plans: publicPlansFixture },
          }}
        />
      </I18nProvider>,
    );

    expect(screen.getByRole("heading", { name: "Disponibles en tu plan" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Próximamente" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "En planes superiores" })).toBeNull();

    const row = (pattern: RegExp) => screen.getByText(pattern).closest("li")!;
    expect(row(/Sincronización automática con EA/).textContent).toContain("Incluido");
    expect(row(/Analíticas de competición por equipo y jugador/).textContent).toContain(
      "Próximamente",
    );
    expect(row(/Analítica de organizador completa/).textContent).toContain("Próximamente");
    expect(row(/Portal público con branding avanzado/).textContent).toContain("Próximamente");
    expect(row(/Notificaciones:/).textContent).toContain("web, email");
    expect(row(/Notificaciones:/).textContent).not.toContain("anuncios");
  });
});

it("names the billing country selector before hydration", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToString(
    <I18nProvider initialLocale="es">
      <BillingCountrySelect id="country" value="PE" disabled={false} onChange={vi.fn()} />
    </I18nProvider>,
  );
  expect(within(container).getByRole("combobox", { name: /País de facturación/ })).toBeTruthy();
});
