import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { QueryClient } from "@tanstack/react-query";
import {
  organizationInvitationsQueryOptions,
  organizationMembersQueryOptions,
} from "./organization-queries.ts";
import { filterOrganizationMembers, organizationMemberView } from "./organization-members-model.ts";

const member = {
  actorId: "member-a",
  displayName: null,
  email: null,
  role: "member" as const,
  joinedAt: "2026-01-01T00:00:00.000Z",
  access: { kind: "none" as const },
};
afterEach(() => vi.unstubAllGlobals());

describe("organization members query", () => {
  it.each([401, 403, 404])(
    "drops previously cached rows on confirmed refusal %s",
    async (status) => {
      let refused = false;
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          refused
            ? Response.json(
                {
                  code: "organizations.authorization_forbidden",
                  messageKey: "errors.organizations.authorization_forbidden",
                },
                { status },
              )
            : Response.json({ members: [member] }),
        ),
      );
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: Infinity } },
      });
      const options = organizationMembersQueryOptions("org-a");
      await client.fetchQuery(options);
      refused = true;
      expect(await client.fetchQuery(options)).toEqual({ kind: "denied" });
      expect(client.getQueryData(options.queryKey)).toEqual({ kind: "denied" });
      client.clear();
    },
  );

  it("retains cached rows on transient refresh failure and isolates organization keys", async () => {
    let failed = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        failed
          ? Response.json(
              { code: "api.unavailable", messageKey: "errors.api.unavailable" },
              { status: 503 },
            )
          : Response.json({ members: [member] }),
      ),
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    const options = organizationMembersQueryOptions("org-a");
    const cached = await client.fetchQuery(options);
    failed = true;
    await expect(client.fetchQuery(options)).rejects.toThrow();
    expect(client.getQueryData(options.queryKey)).toEqual(cached);
    expect(client.getQueryData(organizationMembersQueryOptions("org-b").queryKey)).toBeUndefined();
    expect(client.defaultQueryOptions(options).placeholderData).toBeUndefined();
    client.clear();
  });

  it("maps absent identity to localized copy and searches only visible name and email", () => {
    const unnamed = organizationMemberView(member, "Miembro sin nombre");
    const named = organizationMemberView(
      {
        ...member,
        actorId: "other",
        displayName: "Lucía",
        email: "visible@example.test",
        role: "staff",
      },
      "Miembro sin nombre",
    );
    expect(unnamed.name).toBe("Miembro sin nombre");
    expect(filterOrganizationMembers([unnamed, named], "lucia", "all")).toEqual([named]);
    expect(filterOrganizationMembers([unnamed, named], "visible@", "staff")).toEqual([named]);
    expect(filterOrganizationMembers([unnamed, named], "null", "all")).toEqual([]);
    expect(filterOrganizationMembers([unnamed, named], "lucia visible", "all")).toEqual([]);
  });
});

describe("organization invitations query", () => {
  it.each([401, 403, 404])("maps a refusal %s to denied", async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            code: "organizations.authorization_forbidden",
            messageKey: "errors.organizations.authorization_forbidden",
          },
          { status },
        ),
      ),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const listed = await client.fetchInfiniteQuery(
      organizationInvitationsQueryOptions("org-a", "pending"),
    );
    expect(listed.pages).toEqual([{ kind: "denied" }]);
    client.clear();
  });

  it("asks for the requested status and caches each status apart", async () => {
    const requested: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        requested.push(new URL(String(input), "https://web.test").search);
        return Response.json({ invitations: [], nextCursor: null });
      }),
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    const revoked = organizationInvitationsQueryOptions("org-a", "revoked");
    expect((await client.fetchInfiniteQuery(revoked)).pages).toEqual([
      { kind: "data", invitations: [], nextCursor: null },
    ]);
    expect(requested).toEqual(["?status=revoked"]);
    expect(
      client.getQueryData(organizationInvitationsQueryOptions("org-a", "pending").queryKey),
    ).toBeUndefined();
    client.clear();
  });
});
