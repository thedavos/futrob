import { FutrobApiError } from "@futrob/sdk";
import type { MobileCopyKey, MobileLanguage } from "./mobile-copy.ts";

/** English for the messages `NativeOnboardingFlow` throws. */
const FLOW_ENGLISH_ERRORS: ReadonlyMap<string, string> = new Map([
  ["Comprueba la invitación antes de confirmar.", "Check the invitation before confirming."],
  ["Elige cómo continuar.", "Choose how to continue."],
  ["La invitación cambió. Revísala otra vez.", "The invitation changed. Check it again."],
  ["Ingresa la invitación.", "Enter an invitation code."],
  ["Espera a que termine la operación actual.", "Wait for the current action to finish."],
  ["Este paso no corresponde al camino elegido.", "This step is not part of your selected path."],
  ["La confirmación ya está en curso.", "Confirmation is already in progress."],
]);

export function onboardingErrorMessage(
  error: Error,
  language: MobileLanguage,
  t: (key: MobileCopyKey) => string,
): string {
  if (error instanceof TypeError) return t("networkError");
  if (!(error instanceof FutrobApiError)) {
    if (language === "es") return error.message;
    if (error.message.startsWith("Completa el paso "))
      return "Complete the missing step before confirming.";
    return FLOW_ENGLISH_ERRORS.get(error.message) ?? error.message;
  }
  if (error.status === 401) return t("noSession");
  if (error.code === "api.rate_limited")
    return `${t("rateLimit")}${error.retryAfterSeconds ? ` ${error.retryAfterSeconds}s` : ""}`;
  if (error.code === "organizations.name_conflict") return t("organizationTaken");
  if (error.code.startsWith("organizations.invitation_")) return t("invalidInvitation");
  if (error.requestId) return `${t("genericError")} (${error.requestId})`;
  return language === "es" ? "Ocurrió un error." : "Something went wrong.";
}
