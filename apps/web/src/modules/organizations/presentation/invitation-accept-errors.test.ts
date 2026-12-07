import { describe, expect, it } from "vite-plus/test";
import { futrobApiError } from "@futrob/sdk/testing";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { invitationAcceptErrorMessage } from "./invitation-accept-errors.ts";

const tEs = createTranslator("es");
const tEn = createTranslator("en");

describe("invitationAcceptErrorMessage", () => {
  it.each([
    ["organizations.invitation_not_found", "No encontramos esa invitación."],
    ["organizations.invitation_expired", "La invitación ha caducado."],
    ["organizations.invitation_revoked", "La invitación fue revocada."],
    ["organizations.invitation_exhausted", "Esta invitación ya alcanzó el número máximo de usos."],
    ["organizations.invitation_invalid", "La invitación ya no es válida."],
    ["organizations.client_error", "No se pudo aceptar la invitación. Inténtalo de nuevo."],
  ] as const)("maps %s in Spanish", (code, message) => {
    expect(invitationAcceptErrorMessage(futrobApiError(400, code), tEs)).toBe(message);
  });

  it("maps error codes in English", () => {
    expect(
      invitationAcceptErrorMessage(futrobApiError(400, "organizations.invitation_expired"), tEn),
    ).toBe("The invitation has expired.");
    expect(invitationAcceptErrorMessage(null, tEn)).toBe(
      "Could not accept the invitation. Please try again.",
    );
  });

  it("falls back for unknown errors", () => {
    expect(invitationAcceptErrorMessage(null, tEs)).toBe(
      "No se pudo aceptar la invitación. Inténtalo de nuevo.",
    );
  });
});
