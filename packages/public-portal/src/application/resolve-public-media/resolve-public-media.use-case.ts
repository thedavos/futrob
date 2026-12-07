import { err, ok, type Result } from "@futrob/shared-kernel";
import { PublicMediaNotFound } from "../../domain/errors/public-portal.errors.ts";
import { publicMediaVersion } from "../../domain/policies/public-media-version.ts";
import type { PublicCompetitionKey } from "../../domain/public-competition-key.ts";
import type { PublicOrganizationReaderPort } from "../../domain/ports/public-organization-reader.port.ts";
import type { PublishedCompetitionReaderPort } from "../../domain/ports/published-competition-reader.port.ts";
import { resolvePublicOrganization } from "../resolve-public-organization.ts";
import { resolvePublishedCompetition } from "../resolve-published-competition.ts";

export interface ResolvePublicMediaDependencies {
  readonly competitions: PublishedCompetitionReaderPort;
  readonly organizations: PublicOrganizationReaderPort;
}

/** The storage key and the version its public URL carries. */
export interface PublicMediaObject {
  readonly key: string;
  readonly version: string;
}

const located = (key: string): PublicMediaObject => ({ key, version: publicMediaVersion(key) });

const notFound = () =>
  new PublicMediaNotFound({
    code: "public_portal.media_not_found",
    message: "No public uploaded image",
  });

/**
 * Storage keys behind the public media route, for the service that streams them. A key names
 * the organization, so it goes only to that service, never into a public response.
 */
export class ResolvePublicMediaUseCase {
  constructor(private readonly deps: ResolvePublicMediaDependencies) {}

  /** The uploaded cover of a competition the portal shows. */
  async competitionCover(input: {
    readonly key: PublicCompetitionKey;
  }): Promise<Result<PublicMediaObject, PublicMediaNotFound>> {
    const resolved = await resolvePublishedCompetition(this.deps.competitions, input.key);
    if (!resolved.isOk()) return err(notFound());
    const { cover } = resolved.value;
    return cover.kind === "upload" ? ok(located(cover.key)) : err(notFound());
  }

  /** The uploaded logo of an organization the portal shows. */
  async organizationLogo(input: {
    readonly slug: string;
  }): Promise<Result<PublicMediaObject, PublicMediaNotFound>> {
    const resolved = await resolvePublicOrganization(this.deps.organizations, input.slug);
    if (!resolved.isOk()) return err(notFound());
    const { logoKey } = resolved.value.organization;
    return logoKey ? ok(located(logoKey)) : err(notFound());
  }
}
