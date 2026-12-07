import { TaggedError } from "@futrob/shared-kernel";

/**
 * One failure for every reason a spectator cannot see a competition: unknown key, draft,
 * registration, archived. The caller learns nothing about which one applied.
 */
export class PublicCompetitionNotFound extends TaggedError("PublicCompetitionNotFound")<{
  code: "public_portal.competition_not_found";
  message: string;
}> {}

/** The team reference names no team of this competition that the portal shows. */
export class PublicTeamNotFound extends TaggedError("PublicTeamNotFound")<{
  code: "public_portal.team_not_found";
  message: string;
}> {}

/**
 * Unknown slug, or an organization without a single public competition: an organization that
 * never published stays invisible.
 */
export class PublicOrganizationNotFound extends TaggedError("PublicOrganizationNotFound")<{
  code: "public_portal.organization_not_found";
  message: string;
}> {}

/** No uploaded image to serve: a preset or monogram, or its owner is not public. */
export class PublicMediaNotFound extends TaggedError("PublicMediaNotFound")<{
  code: "public_portal.media_not_found";
  message: string;
}> {}

export type PublicPortalReadError = PublicCompetitionNotFound;
