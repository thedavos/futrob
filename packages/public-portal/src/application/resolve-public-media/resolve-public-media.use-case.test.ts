import { describe, expect, it } from "vite-plus/test";
import type { CompetitionStatus } from "@futrob/competitions";
import type { PublicOrganizationReaderPort } from "../../domain/ports/public-organization-reader.port.ts";
import { asPublicCompetitionKey } from "../../domain/public-competition-key.ts";
import { ResolvePublicMediaUseCase } from "./resolve-public-media.use-case.ts";
import {
  ORGANIZATION_ID,
  PUBLIC_KEY,
  UPLOAD_KEY,
  competitionSource,
  publishedReader,
} from "../public-portal.test-helper.ts";

const LOGO_KEY = `organization-logos/${ORGANIZATION_ID}/logo.png`;

function organizations(
  status: CompetitionStatus,
  logoKey: string | null = LOGO_KEY,
): PublicOrganizationReaderPort {
  return {
    async findBySlug(slug) {
      return slug === PUBLIC_KEY.organizationSlug
        ? { organizationId: ORGANIZATION_ID, slug, name: "Liga Norte", logoKey }
        : null;
    },
    async listCompetitions() {
      const { name, format, startsOn, endsOn, cover } = competitionSource();
      return [
        {
          key: PUBLIC_KEY,
          name,
          status,
          format,
          startsOn,
          endsOn,
          cover,
          exploreListing: "unlisted",
          updatedAt: new Date("2026-11-01T00:00:00.000Z"),
        },
      ];
    },
  };
}

function subject(
  input: {
    readonly status?: CompetitionStatus;
    readonly cover?: "upload" | "preset";
    readonly logoKey?: string | null;
  } = {},
) {
  const status = input.status ?? "published";
  return new ResolvePublicMediaUseCase({
    competitions: publishedReader(
      competitionSource({
        status,
        ...(input.cover === "preset" ? { cover: { kind: "preset", preset: "cup" } } : {}),
      }),
    ),
    organizations: organizations(status, input.logoKey === undefined ? LOGO_KEY : input.logoKey),
  });
}

describe("ResolvePublicMediaUseCase", () => {
  it("hands the uploaded cover key of a published competition to the media service", async () => {
    const result = await subject().competitionCover({ key: PUBLIC_KEY });

    expect(result.isOk() && result.value).toEqual({
      key: UPLOAD_KEY,
      version: "18298582",
    });
  });

  it("has no cover for a preset, an unpublished competition or an unknown key", async () => {
    for (const [useCase, key] of [
      [subject({ cover: "preset" }), PUBLIC_KEY],
      [subject({ status: "draft" }), PUBLIC_KEY],
      [subject(), asPublicCompetitionKey(PUBLIC_KEY.organizationSlug, "missing")],
    ] as const) {
      const result = await useCase.competitionCover({ key });
      expect(result.isErr() && result.error.code).toBe("public_portal.media_not_found");
    }
  });

  it("hands the uploaded logo key of an organization that published something, listed or not", async () => {
    const result = await subject().organizationLogo({ slug: PUBLIC_KEY.organizationSlug });

    expect(result.isOk() && result.value).toEqual({
      key: LOGO_KEY,
      version: "263f89c4",
    });
  });

  it("has no logo for a monogram, an organization with only drafts or an unknown slug", async () => {
    for (const [useCase, slug] of [
      [subject({ logoKey: null }), PUBLIC_KEY.organizationSlug],
      [subject({ status: "draft" }), PUBLIC_KEY.organizationSlug],
      [subject(), "no-such-organization"],
    ] as const) {
      const result = await useCase.organizationLogo({ slug });
      expect(result.isErr() && result.error.code).toBe("public_portal.media_not_found");
    }
  });
});
