import type { FutrobApiError } from "@futrob/sdk";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

export function invitationAcceptErrorKey(error: FutrobApiError | null): ParameterlessMessageKey {
  if (!error) {
    return "invitations.accept.error.generic";
  }

  switch (error.code) {
    case "organizations.invitation_not_found":
      return "invitations.accept.error.notFound";
    case "organizations.invitation_expired":
      return "invitations.accept.error.expired";
    case "organizations.invitation_revoked":
      return "invitations.accept.error.revoked";
    case "organizations.invitation_exhausted":
      return "invitations.accept.error.exhausted";
    case "organizations.invitation_invalid":
      return "invitations.accept.error.invalid";
    case "organizations.staff_limit_reached":
      return "invitations.accept.error.staffLimit";
    default:
      return "invitations.accept.error.generic";
  }
}

export function invitationAcceptErrorMessage(error: FutrobApiError | null, t: Translator): string {
  return t(invitationAcceptErrorKey(error));
}
