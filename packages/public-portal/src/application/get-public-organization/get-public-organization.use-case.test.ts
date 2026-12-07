import { describe, expect, it } from "vite-plus/test";
import { asOrganizationId } from "@futrob/shared-kernel";
import { parseCalendarDate, type CompetitionStatus } from "@futrob/competitions";
import { asPublicCompetitionKey } from "../../domain/public-competition-key.ts";
import type {
  PublicOrganizationCompetitionSource,
  PublicOrganizationReaderPort,
} from "../../domain/ports/public-organization-reader.port.ts";
import { GetPublicOrganizationUseCase } from "./get-public-organization.use-case.ts";

const ORGANIZATION_ID = asOrganizationId("organization-internal-7");
const LOGO_KEY = `organization-logos/${ORGANIZATION_ID}/logo.png`;
const COVER_KEY = `competition-covers/${ORGANIZATION_ID}/cover.png`;

function competition(
  key: string,
  overrides: Partial<PublicOrganizationCompetitionSource> & { status?: CompetitionStatus } = {},
): PublicOrganizationCompetitionSource {
  return {
    key: asPublicCompetitionKey("liga-norte", key),
    name: `Copa ${key}`,
    status: "published",
    format: "league",
    startsOn: parseCalendarDate("2026-11-01"),
    endsOn: null,
    cover: { kind: "preset", preset: "cup" },
    exploreListing: "listed",
    updatedAt: new Date("2026-11-01T00:00:00.000Z"),
    ...overrides,
  };
}

function reader(
  competitions: readonly PublicOrganizationCompetitionSource[],
  logoKey: string | null = null,
): PublicOrganizationReaderPort {
  return {
    async findBySlug(slug) {
      return slug === "liga-norte"
        ? { organizationId: ORGANIZATION_ID, slug, name: "Liga Norte", logoKey }
        : null;
    },
    async listCompetitions(organizationId) {
      return organizationId === ORGANIZATION_ID ? competitions : [];
    },
  };
}

describe("GetPublicOrganizationUseCase", () => {
  it("lists only listed public competitions, newest update first", async () => {
    const result = await new GetPublicOrganizationUseCase(
      reader([
        competition("older", {
          updatedAt: new Date("2026-10-01T00:00:00.000Z"),
          status: "finished",
        }),
        competition("unlisted", { exploreListing: "unlisted" }),
        competition("draft", { status: "draft" }),
        competition("archived", { status: "archived" }),
        competition("registration", { status: "registration" }),
        competition("newer", {
          updatedAt: new Date("2026-11-10T00:00:00.000Z"),
          cover: { kind: "upload", key: COVER_KEY as never },
        }),
      ]),
    ).execute({ slug: "liga-norte" });

    expect(result.isOk() && result.value).toEqual({
      slug: "liga-norte",
      name: "Liga Norte",
      logo: null,
      competitions: [
        {
          competitionKey: "newer",
          name: "Copa newer",
          status: "published",
          format: "league",
          startsOn: "2026-11-01",
          endsOn: null,
          coverPreset: null,
          coverImage: { version: expect.stringMatching(/^[0-9a-f]{8}$/) },
        },
        {
          competitionKey: "older",
          name: "Copa older",
          status: "finished",
          format: "league",
          startsOn: "2026-11-01",
          endsOn: null,
          coverPreset: "cup",
          coverImage: null,
        },
      ],
    });
  });

  it("publishes an uploaded logo by version only, never its key or the organization id", async () => {
    const result = await new GetPublicOrganizationUseCase(
      reader(
        [competition("copa", { cover: { kind: "upload", key: COVER_KEY as never } })],
        LOGO_KEY,
      ),
    ).execute({ slug: "liga-norte" });

    expect(result.isOk() && result.value.logo?.version).toMatch(/^[0-9a-f]{8}$/);
    const wire = JSON.stringify(result.isOk() && result.value);
    for (const secret of [ORGANIZATION_ID, LOGO_KEY, COVER_KEY, "exploreListing", "updatedAt"]) {
      expect(wire).not.toContain(secret);
    }
  });

  it("shows an organization whose only public competition is unlisted, with an empty list", async () => {
    const result = await new GetPublicOrganizationUseCase(
      reader([competition("unlisted", { exploreListing: "unlisted" })]),
    ).execute({ slug: "liga-norte" });

    expect(result.isOk() && result.value.competitions).toEqual([]);
  });

  it("answers not found for an unknown slug and for an organization that never published", async () => {
    for (const [slug, competitions] of [
      ["no-such-organization", [competition("copa")]],
      ["liga-norte", [competition("draft", { status: "draft" })]],
      ["liga-norte", []],
    ] as const) {
      const result = await new GetPublicOrganizationUseCase(reader(competitions)).execute({ slug });
      expect(result.isErr() && result.error.code).toBe("public_portal.organization_not_found");
    }
  });
});
