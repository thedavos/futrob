import { describe, expect, it } from "vite-plus/test";
import { createFutrobClient } from "../client.ts";
import { mockFetch, parseMockJsonBody, requestUrl } from "../testing/mock-fetch.ts";

describe("authorization SDK resource", () => {
  it("queries effective access with the full contextual scope", async () => {
    let requestedUrl = "";
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        requestedUrl = requestUrl(input);
        return Response.json({
          actorId: "actor-1",
          scope: {
            organizationId: "org-1",
            competitionId: "competition-1",
            teamId: "team-1",
          },
          roles: [{ scopeType: "team", scopeId: "team-1", role: "captain" }],
          permissions: [{ permission: "teams.roster.manage", allowed: true, decidedAt: "team" }],
        });
      }),
    });

    const access = await client.authorization.getEffectiveAccess(
      { organizationId: "org-1", competitionId: "competition-1", teamId: "team-1" },
      ["teams.roster.manage"],
    );

    expect(access.permissions[0]?.allowed).toBe(true);
    expect(requestedUrl).toContain("organizationId=org-1");
    expect(requestedUrl).toContain("competitionId=competition-1");
    expect(requestedUrl).toContain("teamId=team-1");
    expect(requestedUrl).toContain("permissions=teams.roster.manage");
  });

  it("changes a competition role through its scoped endpoint", async () => {
    const requests: Array<{ url: string; method: string | undefined; body: unknown }> = [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        const url = requestUrl(input);
        requests.push({
          url,
          method: init?.method,
          body: parseMockJsonBody(init),
        });
        return Response.json({
          organizationId: "org-1",
          competitionId: "competition-1",
          actorId: "member-1",
          role: "captain",
          createdAt: "2026-08-07T12:00:00.000Z",
        });
      }),
    });

    const result = await client.authorization.changeCompetitionRole(
      "org-1",
      "competition-1",
      "member-1",
      { role: "captain" },
    );

    expect(result.role).toBe("captain");
    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org-1/competitions/competition-1/members/member-1/role",
        method: "PATCH",
        body: { role: "captain" },
      },
    ]);
  });

  it("lists one member's grants across the organization's scopes", async () => {
    const requests: Array<{ url: string; method: string | undefined }> = [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        requests.push({ url: requestUrl(input), method: init?.method });
        return Response.json({
          grants: [
            {
              id: "grant-1",
              organizationId: "org-1",
              actorId: "member 1",
              permission: "results.approve",
              effect: "allow",
              scopeType: "competition",
              scopeId: "competition-a",
              competitionId: "competition-a",
              grantedByActorId: "organizer-1",
              reason: null,
              createdAt: "2026-08-07T12:00:00.000Z",
              updatedAt: "2026-08-07T12:00:00.000Z",
            },
            {
              id: "grant-2",
              organizationId: "org-1",
              actorId: "member 1",
              permission: "encounters.schedule.manage",
              effect: "allow",
              scopeType: "encounter",
              scopeId: "encounter-7",
              competitionId: "competition-a",
              grantedByActorId: "organizer-1",
              reason: null,
              createdAt: "2026-08-07T12:00:00.000Z",
              updatedAt: "2026-08-07T12:00:00.000Z",
            },
          ],
        });
      }),
    });

    const result = await client.authorization.listMemberGrants("org-1", "member 1");

    expect(
      result.grants.map((grant) => [grant.scopeType, grant.scopeId, grant.competitionId]),
    ).toEqual([
      ["competition", "competition-a", "competition-a"],
      ["encounter", "encounter-7", "competition-a"],
    ]);
    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org-1/members/member%201/grants",
        method: "GET",
      },
    ]);
  });

  it("batches effective-access checks across distinct scopes via POST (#406)", async () => {
    let sent: { url: string; method: string | undefined; body: unknown } | undefined;
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        sent = { url: requestUrl(input), method: init?.method, body: parseMockJsonBody(init) };
        return Response.json({
          results: [
            {
              actorId: "actor-1",
              scope: { organizationId: "org-1" },
              roles: [],
              permissions: [
                { permission: "organizations.update", allowed: true, decidedAt: "organization" },
              ],
            },
            {
              actorId: "actor-1",
              scope: { organizationId: "org-1", competitionId: "comp-1" },
              roles: [],
              permissions: [
                {
                  permission: "competitions.sanctions.manage",
                  allowed: false,
                  decidedAt: "competition",
                },
              ],
            },
          ],
        });
      }),
    });

    const batch = await client.authorization.getEffectiveAccessBatch([
      { scope: { organizationId: "org-1" }, permissions: ["organizations.update"] },
      {
        scope: { organizationId: "org-1", competitionId: "comp-1" },
        permissions: ["competitions.sanctions.manage"],
      },
    ]);

    expect(sent).toEqual({
      url: "https://app.example.com/api/v1/authorization/effective-access/batch",
      method: "POST",
      body: {
        requests: [
          { scope: { organizationId: "org-1" }, permissions: ["organizations.update"] },
          {
            scope: { organizationId: "org-1", competitionId: "comp-1" },
            permissions: ["competitions.sanctions.manage"],
          },
        ],
      },
    });
    expect(batch.results).toHaveLength(2);
    expect(batch.results[0]?.permissions[0]?.allowed).toBe(true);
    expect(batch.results[1]?.permissions[0]?.allowed).toBe(false);
  });
});
