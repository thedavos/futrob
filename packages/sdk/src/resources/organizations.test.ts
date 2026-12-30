import { describe, expect, it } from "vite-plus/test";
import { createFutrobClient } from "../client.ts";
import { mockFetch, parseMockJsonBody, requestUrl } from "../testing/mock-fetch.ts";

const profile = {
  organizationId: "org-1",
  name: "Liga Norte",
  slug: "liga-norte",
  timeZone: "America/Lima",
  logo: { kind: "monogram" },
};

function recordingClient(responseBody: unknown, status = 200) {
  const requests: Array<{ url: string; method: string | undefined; body: unknown }> = [];
  const client = createFutrobClient({
    baseUrl: "https://app.example.com/api/v1",
    fetchImpl: mockFetch(async (input, init) => {
      requests.push({
        url: requestUrl(input),
        method: init?.method,
        body: parseMockJsonBody(init),
      });
      return Response.json(responseBody, { status });
    }),
  });
  return { client, requests };
}

describe("organizations SDK resource profile methods", () => {
  it("creates an organization with its time zone and optional slug", async () => {
    const { client, requests } = recordingClient({ ...profile, role: "organizer" }, 201);

    const created = await client.organizations.create({
      name: "Liga Norte",
      timeZone: "America/Lima",
      slug: "liga-norte",
    });

    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations",
        method: "POST",
        body: { name: "Liga Norte", timeZone: "America/Lima", slug: "liga-norte" },
      },
    ]);
    expect(created).toEqual({ ...profile, role: "organizer" });
  });

  it("checks slug availability with the editing organization id", async () => {
    const { client, requests } = recordingClient({
      available: false,
      reason: "taken",
      suggestion: "liga-norte-2",
    });

    const result = await client.organizations.checkSlugAvailability({
      slug: "liga-norte",
      organizationId: "org-1",
    });

    expect(requests[0]).toEqual({
      url: "https://app.example.com/api/v1/organizations/slug-availability",
      method: "POST",
      body: { slug: "liga-norte", organizationId: "org-1" },
    });
    expect(result).toEqual({ available: false, reason: "taken", suggestion: "liga-norte-2" });
  });

  it("reads, patches and sets the logo through the organization's own paths", async () => {
    const { client, requests } = recordingClient(profile);

    await client.organizations.get("org 1/x");
    await client.organizations.updateProfile("org-1", { slug: "norte-fc" });
    await client.organizations.setLogo("org-1", {
      logo: { kind: "upload", key: "organization-logos/org-1/crest.png" },
    });

    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org%201%2Fx",
        method: "GET",
        body: null,
      },
      {
        url: "https://app.example.com/api/v1/organizations/org-1",
        method: "PATCH",
        body: { slug: "norte-fc" },
      },
      {
        url: "https://app.example.com/api/v1/organizations/org-1/logo",
        method: "PUT",
        body: { logo: { kind: "upload", key: "organization-logos/org-1/crest.png" } },
      },
    ]);
  });

  it("refuses an empty profile update before sending anything", async () => {
    const { client, requests } = recordingClient(profile);

    await expect(client.organizations.updateProfile("org-1", {})).rejects.toThrow();
    expect(requests).toEqual([]);
  });
});

describe("organizations SDK member directory", () => {
  it("reads the public encoded path without query inputs and parses restricted access", async () => {
    const payload = {
      members: [
        {
          actorId: "actor-a",
          displayName: null,
          email: null,
          role: "member",
          joinedAt: "2026-01-01T00:00:00.000Z",
          access: {
            kind: "inherited-with-restriction",
            competitions: [{ id: "comp-a", name: "Copa", read: "denied", role: null }],
          },
        },
      ],
    };
    const { client, requests } = recordingClient(payload);
    expect(
      await client.organizations.listMembers("org 1/x", { signal: new AbortController().signal }),
    ).toEqual(payload);
    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org%201%2Fx/members",
        method: "GET",
        body: null,
      },
    ]);
  });

  it("rejects an incomplete or invalid directory response", async () => {
    const { client } = recordingClient({ members: [{ actorId: "actor-a" }] });
    await expect(client.organizations.listMembers("org-a")).rejects.toThrow();
  });
});

describe("organizations SDK issued invitations", () => {
  const invitation = {
    id: "inv-1",
    role: "staff",
    email: "staff@example.test",
    status: "pending",
    redeemPolicy: "multi",
    maxRedemptions: 3,
    redeemedCount: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-08T00:00:00.000Z",
  };

  it("lists one status through the encoded organization path", async () => {
    const { client, requests } = recordingClient({
      invitations: [invitation],
      nextCursor: "next+page/=",
    });

    const result = await client.organizations.listInvitations("org 1/x", { status: "pending" });

    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org%201%2Fx/invitations?status=pending",
        method: "GET",
        body: null,
      },
    ]);
    expect(result).toEqual({ invitations: [invitation], nextCursor: "next+page/=" });
  });

  it("sends the cursor of the previous page encoded in the query string", async () => {
    const { client, requests } = recordingClient({ invitations: [], nextCursor: null });

    await client.organizations.listInvitations("org-1", {
      status: "revoked",
      cursor: "next+page/=",
    });

    expect(requests.map((request) => request.url)).toEqual([
      "https://app.example.com/api/v1/organizations/org-1/invitations?status=revoked&cursor=next%2Bpage%2F%3D",
    ]);
  });

  it("refuses an unknown status before sending anything", async () => {
    const { client, requests } = recordingClient({ invitations: [], nextCursor: null });

    await expect(
      // @ts-expect-error -- the wire only accepts the four invitation statuses
      client.organizations.listInvitations("org-1", { status: "open" }),
    ).rejects.toThrow();
    expect(requests).toEqual([]);
  });

  it("revokes with DELETE and resolves on 204", async () => {
    const requests: Array<{ url: string; method: string | undefined }> = [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        requests.push({ url: requestUrl(input), method: init?.method });
        return new Response(null, { status: 204 });
      }),
    });

    await expect(client.organizations.revokeInvitation("org-1", "inv 1")).resolves.toBeUndefined();
    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org-1/invitations/inv%201",
        method: "DELETE",
      },
    ]);
  });

  it("redeems both organization and competition invitations through POST /invitations/accept", async () => {
    const orgPayload = {
      organizationId: "org-1",
      organizationName: "Liga Norte",
      role: "staff",
      competitionId: null,
      competitionName: null,
      competitionRole: null,
      destination: { kind: "organization", organizationId: "org-1" },
    };
    const org = recordingClient(orgPayload);
    const redeemedOrg = await org.client.organizations.redeemInvitation({ token: "org-staff-tok" });
    expect(org.requests).toEqual([
      {
        url: "https://app.example.com/api/v1/invitations/accept",
        method: "POST",
        body: { token: "org-staff-tok" },
      },
    ]);
    expect(redeemedOrg).toEqual(orgPayload);

    const compPayload = {
      organizationId: "org-1",
      organizationName: "Liga Norte",
      role: "member",
      competitionId: "comp-1",
      competitionName: "Copa Invierno",
      competitionRole: "player",
      destination: { kind: "competition", organizationId: "org-1", competitionId: "comp-1" },
    };
    const comp = recordingClient(compPayload);
    const redeemedComp = await comp.client.organizations.redeemInvitation({ token: "comp-tok" });
    expect(comp.requests).toEqual([
      {
        url: "https://app.example.com/api/v1/invitations/accept",
        method: "POST",
        body: { token: "comp-tok" },
      },
    ]);
    expect(redeemedComp).toEqual(compPayload);
  });

  it("previews both organization and competition invitations through POST /invitations/preview", async () => {
    const orgPreview = {
      kind: "organization",
      organizationId: "org-1",
      organizationName: "Liga Norte",
      role: "staff",
      expiresAt: "2026-12-31T00:00:00.000Z",
    };
    const org = recordingClient(orgPreview);
    expect(await org.client.organizations.previewInvitation({ token: "org-tok" })).toEqual(
      orgPreview,
    );
    expect(org.requests).toEqual([
      {
        url: "https://app.example.com/api/v1/invitations/preview",
        method: "POST",
        body: { token: "org-tok" },
      },
    ]);

    const compPreview = {
      kind: "competition",
      organizationId: "org-1",
      organizationName: "Liga Norte",
      competitionId: "comp-1",
      competitionName: "Copa Invierno",
      competitionRole: "captain",
      expiresAt: "2026-12-31T00:00:00.000Z",
    };
    const comp = recordingClient(compPreview);
    expect(await comp.client.organizations.previewInvitation({ token: "comp-tok" })).toEqual(
      compPreview,
    );
  });
});
