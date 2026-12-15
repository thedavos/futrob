// @vitest-environment jsdom

import type { PropsWithChildren, ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ListOrganizationAuditQuery } from "@futrob/api-contracts";
import { ToastProvider } from "@futrob/ui";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PlayerCompetitionsExplorePage } from "@/modules/competitions/presentation/explore/explore-competitions-page.tsx";
import { exploreCompetitionFixture } from "@/modules/competitions/presentation/explore/explore-competitions.fixtures.ts";
import { SessionActorContext } from "./session-actor.ts";
import { useOrganizationAuditQuery } from "@/modules/organizations/presentation/audit/audit-queries.ts";
import { useMyMatchesQuery } from "@/modules/statistics/presentation/statistics-queries.ts";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));

const auditEntry = (
  id: string,
  organizationId = "org-1",
  competitionId: string | null = "comp-1",
) => ({
  id,
  organizationId,
  competitionId,
  actorId: "actor-1",
  actorName: "María Torres",
  action: "sanctions.imposed",
  reason: "Motivo",
  occurredAt: "2026-11-10T12:00:00.000Z",
  requestId: "req-1",
  object: {
    type: "sanction" as const,
    id: `sanction-${id}`,
    label: "Cóndor FC",
    href: null,
  },
});

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("scopedPlaceholderData on audit queries", () => {
  it("keeps dimmed rows across filter and cursor changes within the same actor, organization, and competition", async () => {
    const secondPage = deferredResponse();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), "https://web.test");
        if (url.searchParams.get("cursor") === "page-2") return secondPage.promise;
        return Response.json({ entries: [auditEntry("row-1")], nextCursor: "page-2" });
      }),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result, rerender } = renderHook(
      ({
        actorId,
        organizationId,
        query,
      }: {
        actorId: string | null;
        organizationId: string;
        query: ListOrganizationAuditQuery;
      }) => useOrganizationAuditQuery(organizationId, query, true),
      {
        initialProps: {
          actorId: "actor-1",
          organizationId: "org-1",
          query: { competitionId: "comp-1", limit: 25 } as ListOrganizationAuditQuery,
        },
        wrapper: ({ children }: PropsWithChildren) => (
          <QueryClientProvider client={client}>
            <SessionActorContext value="actor-1">{children}</SessionActorContext>
          </QueryClientProvider>
        ),
      },
    );

    await waitFor(() => expect(result.current.data?.entries[0]?.id).toBe("row-1"));
    expect(result.current.isPlaceholderData).toBe(false);

    rerender({
      actorId: "actor-1",
      organizationId: "org-1",
      query: { competitionId: "comp-1", cursor: "page-2", limit: 25 },
    });

    await waitFor(() => expect(result.current.isPlaceholderData).toBe(true));
    expect(result.current.data?.entries[0]?.id).toBe("row-1");

    await act(async () => {
      secondPage.resolve(Response.json({ entries: [auditEntry("row-2")], nextCursor: null }));
    });
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data?.entries[0]?.id).toBe("row-2");
  });

  it("never reuses previous rows when switching account, organization, competition, or after 403", async () => {
    const pending = deferredResponse();
    let mode: "ok" | "pending" | "forbidden" = "ok";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        if (mode === "pending") return pending.promise;
        if (mode === "forbidden") {
          return Response.json(
            {
              code: "organizations.authorization_forbidden",
              messageKey: "errors.organizations.authorization_forbidden",
            },
            { status: 403 },
          );
        }
        return Response.json({ entries: [auditEntry("row-1")], nextCursor: null });
      }),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let currentActor: string | null = "actor-1";
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <SessionActorContext value={currentActor}>{children}</SessionActorContext>
      </QueryClientProvider>
    );

    const { result, rerender } = renderHook(
      ({ organizationId, query }: { organizationId: string; query: ListOrganizationAuditQuery }) =>
        useOrganizationAuditQuery(organizationId, query, true),
      {
        initialProps: {
          organizationId: "org-1",
          query: { competitionId: "comp-1", limit: 25 } as ListOrganizationAuditQuery,
        },
        wrapper,
      },
    );

    await waitFor(() => expect(result.current.data?.entries[0]?.id).toBe("row-1"));

    // 1. Different competition -> must NOT keep placeholder rows
    mode = "pending";
    rerender({ organizationId: "org-1", query: { competitionId: "comp-2", limit: 25 } });
    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.data).toBeUndefined();

    // Return to comp-1 (cached)
    mode = "ok";
    rerender({ organizationId: "org-1", query: { competitionId: "comp-1", limit: 25 } });
    await waitFor(() => expect(result.current.data?.entries[0]?.id).toBe("row-1"));

    // 2. Different organization -> must NOT keep placeholder rows
    mode = "pending";
    rerender({ organizationId: "org-2", query: { competitionId: "comp-1", limit: 25 } });
    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.data).toBeUndefined();

    // Return to org-1
    mode = "ok";
    rerender({ organizationId: "org-1", query: { competitionId: "comp-1", limit: 25 } });
    await waitFor(() => expect(result.current.data?.entries[0]?.id).toBe("row-1"));

    // 3. Different account (SessionActorContext) -> must NOT keep placeholder rows
    mode = "pending";
    currentActor = "actor-2";
    rerender({ organizationId: "org-1", query: { competitionId: "comp-1", limit: 25 } });
    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.data).toBeUndefined();

    // Return to actor-1 and trigger a 403 on a new filter -> must drop placeholder data on 403
    // and never reuse pre-403 rows on a subsequent filter change
    currentActor = "actor-1";
    mode = "ok";
    rerender({ organizationId: "org-1", query: { competitionId: "comp-1", limit: 25 } });
    await waitFor(() => expect(result.current.data?.entries[0]?.id).toBe("row-1"));

    mode = "forbidden";
    rerender({
      organizationId: "org-1",
      query: { competitionId: "comp-1", action: "sanctions.imposed", limit: 25 },
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPlaceholderData).toBe(false);

    mode = "pending";
    rerender({
      organizationId: "org-1",
      query: { competitionId: "comp-1", action: "sanctions.revoked", limit: 25 },
    });
    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.data).toBeUndefined();
  });

  it("drops cached audit rows on 403 and keeps them hidden if a subsequent retry fails with 503", async () => {
    let call = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        call += 1;
        if (call === 1) {
          return Response.json({ entries: [auditEntry("row-1")], nextCursor: "cursor-2" });
        }
        if (call === 2) {
          return Response.json(
            {
              code: "organizations.authorization_forbidden",
              messageKey: "errors.organizations.authorization_forbidden",
            },
            { status: 403 },
          );
        }
        return Response.json(
          { code: "api.unavailable", messageKey: "errors.api.unavailable" },
          { status: 503 },
        );
      }),
    );

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, retryDelay: 0 } },
    });
    const { result } = renderHook(
      () => useOrganizationAuditQuery("org-1", { competitionId: "comp-1", limit: 25 }, true),
      {
        wrapper: ({ children }: PropsWithChildren) => (
          <QueryClientProvider client={client}>
            <SessionActorContext value="actor-1">{children}</SessionActorContext>
          </QueryClientProvider>
        ),
      },
    );

    await waitFor(() => expect(result.current.data?.entries[0]?.id).toBe("row-1"));

    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toMatchObject({ status: 403 });
    expect(result.current.data).toBeUndefined();

    // Retry fails with 503 -> pre-403 rows must stay purged.
    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(call).toBeGreaterThanOrEqual(3);
    expect(result.current.error).toMatchObject({ status: 503 });
    expect(result.current.data).toBeUndefined();
  });
});

describe("scopedPlaceholderData on personal matches query", () => {
  it("retains previous matches only within the same actor and competition scope", async () => {
    const pending = deferredResponse();
    let mode: "ok" | "pending" = "ok";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        if (mode === "pending") return pending.promise;
        return Response.json({ matches: [], nextCursor: null });
      }),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result, rerender } = renderHook(
      ({ filters }: { filters: { competitionId?: string; position?: string } }) =>
        useMyMatchesQuery(filters),
      {
        initialProps: { filters: { competitionId: "comp-1", position: "forward" } },
        wrapper: ({ children }: PropsWithChildren) => (
          <QueryClientProvider client={client}>
            <SessionActorContext value="actor-1">{children}</SessionActorContext>
          </QueryClientProvider>
        ),
      },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // Same competition, different position -> retains placeholder data
    mode = "pending";
    rerender({ filters: { competitionId: "comp-1", position: "midfielder" } });
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(true));

    // Different competition -> drops placeholder data immediately
    rerender({ filters: { competitionId: "comp-2", position: "midfielder" } });
    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.data).toBeUndefined();
  });
});

describe("Explore competitions refusal handling on paginated active query", () => {
  it("hides previously loaded cards and cursor when loading the next page is refused with 403 and keeps them hidden if retry fails with 503", async () => {
    let exploreCall = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname.endsWith("/competitions/explore")) {
          exploreCall += 1;
          if (exploreCall === 1) {
            return Response.json({
              total: 2,
              nextCursor: "cursor-2",
              items: [
                exploreCompetitionFixture({
                  competition: { id: "comp-1", name: "Liga Refusal Test" },
                }),
              ],
            });
          }
          if (exploreCall === 2) {
            return Response.json(
              { code: "authorization.forbidden", messageKey: "errors.authorization.forbidden" },
              { status: 403 },
            );
          }
          return Response.json(
            { code: "api.unavailable", messageKey: "errors.api.unavailable" },
            { status: 503 },
          );
        }
        if (url.pathname.endsWith("/organizations/mine")) {
          return Response.json({ memberships: [] });
        }
        if (url.pathname.endsWith("/competitions/mine")) {
          return Response.json({ competitions: [] });
        }
        return Response.json({}, { status: 404 });
      }),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <SessionActorContext value="actor-1">
          <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
            <ToastProvider closeLabel="Cerrar" label="Notificaciones">
              <PlayerCompetitionsExplorePage
                onSearchChange={() => undefined}
                search={{
                  q: "",
                  format: undefined,
                  status: undefined,
                  region: undefined,
                  platform: undefined,
                  sort: "updated-desc",
                }}
              />
            </ToastProvider>
          </I18nProvider>
        </SessionActorContext>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Liga Refusal Test")).toBeTruthy();
    const loadMore = screen.getByRole("button", { name: "Mostrar más" });

    fireEvent.click(loadMore);

    await waitFor(() => expect(screen.queryByText("Liga Refusal Test")).toBeNull());
    expect(screen.queryByRole("button", { name: "Mostrar más" })).toBeNull();
    expect(await screen.findByRole("alert")).toBeTruthy();

    // Retry fails with transient 503 -> wait for the 503 error to publish, then verify cards stay gone.
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => {
      const queries = client.getQueryCache().findAll({ queryKey: ["competitions", "explore"] });
      const active = queries[0];
      expect(active?.state.status).toBe("error");
      expect(active?.state.error).toMatchObject({ status: 503 });
      expect(active?.state.data).toBeUndefined();
    });
    expect(screen.queryByText("Liga Refusal Test")).toBeNull();
    expect(screen.queryByRole("button", { name: "Mostrar más" })).toBeNull();
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
