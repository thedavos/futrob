import type {
  OrganizationProfileDto,
  UpdateOrganizationProfileRequest,
} from "@futrob/api-contracts";
import type { FutrobApiError } from "@futrob/sdk";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { SupportError } from "@/shared/presentation/support-error-alert.tsx";
import type {
  OrganizationProfileErrors,
  OrganizationProfileValue,
} from "./organization-profile-fields.tsx";
import type { LogoChoice } from "./organization-logo-picker.tsx";

export type SettingsReview = Readonly<{
  profile: OrganizationProfileDto;
  patch: UpdateOrganizationProfileRequest;
  logo: LogoChoice;
}>;

export function initialValue(profile: OrganizationProfileDto): OrganizationProfileValue {
  return {
    name: profile.name,
    slug: profile.slug,
    timeZone: profile.timeZone,
    logo: { kind: "keep" },
  };
}

/** Only the fields that differ from the stored profile; the rest stay `undefined`. */
export function changedFields(
  profile: OrganizationProfileDto,
  value: OrganizationProfileValue,
): UpdateOrganizationProfileRequest {
  return {
    name: value.name !== profile.name ? value.name : undefined,
    slug: value.slug.trim() !== profile.slug ? value.slug.trim() : undefined,
    timeZone: value.timeZone !== profile.timeZone ? value.timeZone : undefined,
  };
}

/** A picked file always saves; removing is only a change when a logo is stored. */
export function logoNeedsSaving(
  profile: OrganizationProfileDto,
  value: OrganizationProfileValue,
): boolean {
  switch (value.logo.kind) {
    case "file":
      return true;
    case "monogram":
      return profile.logo.kind === "upload";
    case "keep":
      return false;
    default: {
      const _exhaustive: never = value.logo;
      return _exhaustive;
    }
  }
}

export function fieldError(
  error: FutrobApiError | null,
  t: Translator,
): { errors: OrganizationProfileErrors; focus: "name" | "slug" } | null {
  if (!error) return null;
  switch (error.code) {
    case "organizations.name_conflict":
      return { errors: { name: t("organizations.create.name.conflict") }, focus: "name" };
    case "organizations.invalid_name":
      return { errors: { name: t("organizations.create.name.invalid") }, focus: "name" };
    case "organizations.slug_conflict":
      return { errors: { slug: t("organizations.settings.taken") }, focus: "slug" };
    case "organizations.invalid_slug":
      return { errors: { slug: t("organizations.profile.slug.invalid") }, focus: "slug" };
    default:
      return null;
  }
}

export function supportError(error: FutrobApiError | null, message: string): SupportError {
  return {
    message,
    requestId: error?.requestId,
    retryAfterSeconds: error?.retryAfterSeconds,
  };
}
