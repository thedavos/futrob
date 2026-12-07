import { compareByTime, err, ok, TIME_SORT_DIRECTION, type Result } from "@futrob/shared-kernel";
import type { PublicOrganization } from "../../domain/entities/public-competition.ts";
import type { PublicOrganizationNotFound } from "../../domain/errors/public-portal.errors.ts";
import { publicMediaVersion } from "../../domain/policies/public-media-version.ts";
import type { PublicOrganizationReaderPort } from "../../domain/ports/public-organization-reader.port.ts";
import { publicCover } from "../public-cover.ts";
import { resolvePublicOrganization } from "../resolve-public-organization.ts";

export class GetPublicOrganizationUseCase {
  constructor(private readonly organizations: PublicOrganizationReaderPort) {}

  /**
   * The public page of an organization: name, logo and its listed public competitions, newest
   * update first. An unlisted competition stays reachable by its own link but is not listed.
   */
  async execute(input: {
    readonly slug: string;
  }): Promise<Result<PublicOrganization, PublicOrganizationNotFound>> {
    const resolved = await resolvePublicOrganization(this.organizations, input.slug);
    if (!resolved.isOk()) return err(resolved.error);
    const { organization, visible } = resolved.value;
    return ok({
      slug: organization.slug,
      name: organization.name,
      logo: organization.logoKey ? { version: publicMediaVersion(organization.logoKey) } : null,
      competitions: visible
        .filter((competition) => competition.exploreListing === "listed")
        .sort(compareByTime((competition) => competition.updatedAt, TIME_SORT_DIRECTION.desc))
        .map((competition) => ({
          competitionKey: competition.key.competition,
          name: competition.name,
          status: competition.status,
          format: competition.format,
          startsOn: competition.startsOn,
          endsOn: competition.endsOn,
          ...publicCover(competition.cover),
        })),
    });
  }
}
