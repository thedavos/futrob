declare const organizationSlugBrand: unique symbol;

/** Public, unique, URL-safe identifier of an organization, e.g. `liga-norte`. */
export type OrganizationSlug = string & { readonly [organizationSlugBrand]: true };

export const ORGANIZATION_SLUG_MIN_LENGTH = 3;
export const ORGANIZATION_SLUG_MAX_LENGTH = 48;

/**
 * Words that would shadow an app route or brand name: the public portal lives at
 * `/{organizationSlug}/{competitionKey}` (ADR-0024), next to the app's own top-level routes.
 */
export const RESERVED_ORGANIZATION_SLUGS: ReadonlySet<string> = new Set([
  "account",
  "admin",
  "api",
  "app",
  "auth",
  "email",
  "entry-invitations",
  "explore",
  "forgot-password",
  "futrob",
  "invitations",
  "login",
  "logout",
  "media",
  "new",
  "onboarding",
  "orgs",
  "player",
  "pricing",
  "privacy",
  "refunds",
  "reset-password",
  "roster-invitations",
  "settings",
  "signup",
  "support",
  "terms",
  "verify-email",
]);

const SLUG_FORMAT = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Reads a slug already saved. A word reserved after it was assigned stays readable, so the
 * organization keeps loading; only new assignments go through `parseOrganizationSlug`.
 */
export function parseStoredOrganizationSlug(input: string): OrganizationSlug | null {
  const value = input.trim();
  if (value.length < ORGANIZATION_SLUG_MIN_LENGTH) return null;
  if (value.length > ORGANIZATION_SLUG_MAX_LENGTH) return null;
  if (!SLUG_FORMAT.test(value)) return null;
  // SAFETY: the value matches the slug format and length bounds.
  return value as OrganizationSlug;
}

/** Accepts a slug to assign only in its final form and not reserved; it never rewrites the input. */
export function parseOrganizationSlug(input: string): OrganizationSlug | null {
  const value = parseStoredOrganizationSlug(input);
  return value && !RESERVED_ORGANIZATION_SLUGS.has(value) ? value : null;
}

const FALLBACK_SLUG_BASE = "org";

/** Derives a slug base from free text: no diacritics, lowercase, words joined by `-`. */
export function slugifyOrganizationText(text: string): string {
  const base = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, ORGANIZATION_SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");
  return base.length >= ORGANIZATION_SLUG_MIN_LENGTH ? base : FALLBACK_SLUG_BASE;
}

/**
 * Candidate slugs for `text`, best first: the plain base, then `base-2`, `base-3`…
 * Every candidate is a valid slug; a reserved base is skipped.
 */
export function* organizationSlugCandidates(text: string): Generator<OrganizationSlug> {
  const base = slugifyOrganizationText(text);
  for (let attempt = 1; ; attempt += 1) {
    const suffix = attempt === 1 ? "" : `-${attempt}`;
    const trimmedBase = base.slice(0, ORGANIZATION_SLUG_MAX_LENGTH - suffix.length);
    const candidate = parseOrganizationSlug(`${trimmedBase.replace(/-+$/g, "")}${suffix}`);
    if (candidate) yield candidate;
  }
}
