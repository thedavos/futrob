import { err, ok, type Result } from "@futrob/shared-kernel";
import { PublicOrganizationNotFound } from "../domain/errors/public-portal.errors.ts";
import {
  isPubliclyVisibleStatus,
  type PublicCompetitionStatus,
} from "../domain/policies/public-visibility.ts";
import type {
  PublicOrganizationCompetitionSource,
  PublicOrganizationReaderPort,
  PublicOrganizationSource,
} from "../domain/ports/public-organization-reader.port.ts";

export type VisibleOrganizationCompetition = PublicOrganizationCompetitionSource & {
  readonly status: PublicCompetitionStatus;
};

/**
 * The organization gate. An organization is public once one of its competitions is: an unknown
 * slug and an organization that never published fail identically.
 */
export async function resolvePublicOrganization(
  reader: PublicOrganizationReaderPort,
  slug: string,
): Promise<
  Result<
    {
      readonly organization: PublicOrganizationSource;
      readonly visible: readonly VisibleOrganizationCompetition[];
    },
    PublicOrganizationNotFound
  >
> {
  const organization = await reader.findBySlug(slug);
  const competitions = organization
    ? await reader.listCompetitions(organization.organizationId)
    : [];
  const visible = competitions.flatMap((competition): VisibleOrganizationCompetition[] => {
    const { status } = competition;
    return isPubliclyVisibleStatus(status) ? [{ ...competition, status }] : [];
  });
  if (!organization || visible.length === 0) {
    return err(
      new PublicOrganizationNotFound({
        code: "public_portal.organization_not_found",
        message: "Organization has no public competition",
      }),
    );
  }
  return ok({ organization, visible });
}
