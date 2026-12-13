import {
  publicResultSocialPath,
  RESULT_GRAPHIC_DIMENSIONS,
  type GetPublicResultResponse,
  type GetPublicOrganizationResponse,
  type PublicCompetitionDto,
} from "@futrob/api-contracts";
import { COMPETITION_COVER_ASSETS } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import {
  absoluteUrl,
  DEFAULT_SOCIAL_IMAGE,
  publicPageHead,
} from "@/shared/infrastructure/seo/page-head.ts";
import { resultSummary } from "./result-summary.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  PORTAL_SECTIONS,
  portalOrganizationPath,
  portalPath,
  portalTeamPath,
  type PortalRef,
  type PortalSection,
} from "./public-portal-model.ts";

const SECTION_TITLE_KEYS = {
  cover: "portal.section.cover",
  calendar: "portal.section.calendar",
  standings: "portal.section.standings",
  bracket: "portal.section.bracket",
  teams: "portal.section.teams",
  rankings: "portal.section.rankings",
  rules: "portal.section.rules",
} as const satisfies Record<PortalSection, string>;

/** Section a pathname renders, or null when it is not one of this competition's portal pages. */
export function portalSectionAt(ref: PortalRef, pathname: string): PortalSection | null {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return PORTAL_SECTIONS.find((section) => portalPath(ref, section) === normalized) ?? null;
}

/** Pixel size of the bundled cover illustrations: square presets, a portrait classic trophy. */
const COVER_SIZE = { width: 1254, height: 1254 } as const;
const CLASSIC_COVER_SIZE = { width: 526, height: 640 } as const;

type CompetitionImage = Pick<PublicCompetitionDto, "name" | "coverPreset" | "coverImageUrl">;

interface SocialImage {
  readonly url: string;
  /** A generated PNG has known dimensions. An uploaded cover or logo may have any size. */
  readonly landscapePng?: boolean;
  readonly size: { readonly width: number; readonly height: number } | null;
}

/** The uploaded cover when there is one, else the preset illustration the hero also shows. */
function competitionSocialImage(origin: string, competition: CompetitionImage): SocialImage {
  if (competition.coverImageUrl) return { url: competition.coverImageUrl, size: null };
  return {
    url: absoluteUrl(origin, COMPETITION_COVER_ASSETS[competition.coverPreset ?? "cup"].src),
    size: competition.coverPreset === "classic" ? CLASSIC_COVER_SIZE : COVER_SIZE,
  };
}

/** Open Graph and Twitter tags of one public page; they replace the root defaults by key. */
function socialHead(input: {
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly image: SocialImage;
  readonly imageAlt: string;
}) {
  const { description, image, imageAlt, title, url } = input;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: image.url },
      ...(image.size
        ? [
            { property: "og:image:width", content: String(image.size.width) },
            { property: "og:image:height", content: String(image.size.height) },
          ]
        : []),
      { property: "og:image:alt", content: imageAlt },
      ...(image.landscapePng ? [{ property: "og:image:type", content: "image/png" }] : []),
      { name: "twitter:card", content: image.landscapePng ? "summary_large_image" : "summary" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: image.url },
      { name: "twitter:image:alt", content: imageAlt },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

/**
 * `<head>` of a portal page (SEO-01): its own title, a canonical URL without query, and Open
 * Graph / Twitter tags with the competition cover. Child tags replace the root defaults by
 * name/property, so a shared link never previews as the generic Futrob card.
 */
export function portalHead(input: {
  readonly origin: string;
  readonly ref: PortalRef;
  readonly competition: CompetitionImage;
  readonly section: PortalSection | null;
  readonly t: Translator;
}) {
  const { origin, ref, competition, t } = input;
  const section = input.section ?? "cover";
  return socialHead({
    title:
      section === "cover"
        ? `${competition.name} | Futrob`
        : `${t(SECTION_TITLE_KEYS[section])} · ${competition.name} | Futrob`,
    description: t("portal.meta.description", { name: competition.name }),
    url: `${origin}${portalPath(ref, section)}`,
    image: competitionSocialImage(origin, competition),
    imageAlt: competition.name,
  });
}

/** `<head>` of `/{organizationSlug}`: its logo when uploaded, the Futrob card otherwise. */
export function portalOrganizationHead(input: {
  readonly origin: string;
  readonly organization: GetPublicOrganizationResponse["organization"];
  readonly t: Translator;
}) {
  const { organization, origin, t } = input;
  return socialHead({
    title: `${organization.name} | Futrob`,
    description: t("portal.organization.meta.description", { name: organization.name }),
    url: `${origin}${portalOrganizationPath(organization.slug)}`,
    image: organization.logoUrl
      ? { url: organization.logoUrl, size: null }
      : { url: absoluteUrl(origin, DEFAULT_SOCIAL_IMAGE.path), size: DEFAULT_SOCIAL_IMAGE },
    imageAlt: organization.name,
  });
}

/** `<head>` of a team page: `{team} · {competition} | Futrob`, previewed with the cover. */
export function portalTeamHead(input: {
  readonly origin: string;
  readonly ref: PortalRef;
  readonly teamRef: string;
  readonly teamName: string;
  readonly competition: CompetitionImage;
  readonly t: Translator;
}) {
  const { competition, origin, ref, t, teamName, teamRef } = input;
  return socialHead({
    title: `${teamName} · ${competition.name} | Futrob`,
    description: t("portal.team.meta.description", {
      team: teamName,
      competition: competition.name,
    }),
    url: `${origin}${portalTeamPath(ref, teamRef)}`,
    image: competitionSocialImage(origin, competition),
    imageAlt: competition.name,
  });
}

/** Always derive the destination and asset host from the canonical public projection. */
export function portalResultHead(
  data: GetPublicResultResponse & { ref: PortalRef },
  locale: Locale,
  t: Translator,
) {
  const { result, ref } = data;
  const url = new URL(result.url);
  const description = resultSummary(result, t);
  const title = `${result.home.name} – ${result.away.name} · ${result.competitionName} | Futrob`;
  if (!data.socialPreview)
    return publicPageHead({ origin: url.origin, path: url.pathname, title, description });
  const image = new URL(
    publicResultSocialPath(ref.organizationSlug, ref.competitionKey, result.ref),
    url.origin,
  );
  image.searchParams.set("locale", locale);
  image.searchParams.set("v", result.version);
  return socialHead({
    title,
    description,
    url: url.origin + url.pathname,
    image: { url: image.href, size: RESULT_GRAPHIC_DIMENSIONS.social, landscapePng: true },
    imageAlt: description,
  });
}
