/** The generic Futrob card, served from `public/og`. */
export const DEFAULT_SOCIAL_IMAGE = {
  path: "/og/futrob-default.png",
  width: 1200,
  height: 630,
} as const;

/**
 * Crawlers resolve `og:image` against nothing, so a site path needs the origin. Uploaded images
 * already arrive absolute from the API.
 */
export function absoluteUrl(origin: string, src: string): string {
  return /^(https?:|data:)/.test(src) ? src : `${origin}${src}`;
}

/** Open Graph and Twitter defaults every page inherits until its route sets its own. */
export function siteSocialMeta(input: {
  readonly origin: string;
  readonly ogLocale: string;
  readonly title: string;
  readonly description: string;
  readonly imageAlt: string;
}) {
  const image = absoluteUrl(input.origin, DEFAULT_SOCIAL_IMAGE.path);
  return [
    { property: "og:type", content: "website" },
    { property: "og:locale", content: input.ogLocale },
    { property: "og:site_name", content: "Futrob" },
    { property: "og:title", content: input.title },
    { property: "og:description", content: input.description },
    { property: "og:image", content: image },
    { property: "og:image:width", content: String(DEFAULT_SOCIAL_IMAGE.width) },
    { property: "og:image:height", content: String(DEFAULT_SOCIAL_IMAGE.height) },
    { property: "og:image:alt", content: input.imageAlt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: input.title },
    { name: "twitter:description", content: input.description },
    { name: "twitter:image", content: image },
    { name: "twitter:image:alt", content: input.imageAlt },
  ];
}

/**
 * `<head>` of an indexable page that keeps the default image: title, description, the canonical
 * URL and the Open Graph / Twitter copy that would otherwise repeat the landing's.
 */
export function publicPageHead(input: {
  readonly origin: string;
  readonly path: string;
  readonly title: string;
  readonly description: string;
}) {
  const url = `${input.origin}${input.path}`;
  return {
    meta: [
      { title: input.title },
      { name: "description", content: input.description },
      { property: "og:url", content: url },
      { property: "og:title", content: input.title },
      { property: "og:description", content: input.description },
      { name: "twitter:title", content: input.title },
      { name: "twitter:description", content: input.description },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}
