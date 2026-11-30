import { describe, expect, it } from "vite-plus/test";
import { CompetitionsClientError } from "../competitions-browser-client.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { entryInvitationErrorMessage } from "./entry-invitation-copy.ts";

const es = createTranslator("es");

describe("entryInvitationErrorMessage", () => {
  it("explains a full competition from its wire code", () => {
    expect(
      entryInvitationErrorMessage(
        es,
        new CompetitionsClientError(409, "competitions.capacity_reached"),
        "Algo falló.",
      ),
    ).toBe("La competición ya alcanzó su cupo de equipos.");
  });

  it("falls back for unknown codes and values without a code", () => {
    expect(
      entryInvitationErrorMessage(
        es,
        new CompetitionsClientError(400, "unknown.code"),
        "Algo falló.",
      ),
    ).toBe("Algo falló.");
    expect(entryInvitationErrorMessage(es, null, "Algo falló.")).toBe("Algo falló.");
  });
});
