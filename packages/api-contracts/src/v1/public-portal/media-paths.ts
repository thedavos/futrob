/** Only public addresses belong in media URLs. Uploaded object keys contain tenant IDs. */
const publicOrganizationMediaPath = (organizationSlug: string) =>
  `/media/public/organizations/${encodeURIComponent(organizationSlug)}`;

export function publicOrganizationLogoPath(organizationSlug: string): string {
  return `${publicOrganizationMediaPath(organizationSlug)}/logo`;
}

const publicCompetitionMediaPath = (slug: string, key: string) =>
  `${publicOrganizationMediaPath(slug)}/competitions/${encodeURIComponent(key)}`;

export function publicCompetitionCoverPath(
  organizationSlug: string,
  competitionKey: string,
): string {
  return `${publicCompetitionMediaPath(organizationSlug, competitionKey)}/cover`;
}

export function publicResultSocialPath(
  organizationSlug: string,
  competitionKey: string,
  resultRef: string,
) {
  return `${publicCompetitionMediaPath(organizationSlug, competitionKey)}/results/${encodeURIComponent(resultRef)}/social.png`;
}
