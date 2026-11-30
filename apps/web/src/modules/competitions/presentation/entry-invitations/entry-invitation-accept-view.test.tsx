// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { EntryInvitationPreviewDto } from "@futrob/api-contracts";
import { I18nProvider, useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { EntryInvitationAcceptView } from "./entry-invitation-accept-view.tsx";

afterEach(cleanup);

const preview: EntryInvitationPreviewDto = {
  invitation: {
    id: "inv-1",
    channel: "directed",
    status: "pending",
    message: null,
    expiresAt: "2026-10-27T12:00:00.000Z",
  },
  competition: {
    id: "cmp-1",
    organizationId: "org-1",
    organizationName: "Liga Andina",
    name: "Liga Interclubes",
    platform: "playstation",
    gameEdition: "FC 26",
    status: "draft",
  },
  suggestedTeamNames: [],
  existing: null,
};

function SwitchToEnglish() {
  const { setLocale } = useI18n();
  return (
    <button onClick={() => void setLocale("en")} type="button">
      switch-locale
    </button>
  );
}

describe("EntryInvitationAcceptView", () => {
  it("translates a visible validation error when the locale changes", async () => {
    const user = userEvent.setup();
    render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <SwitchToEnglish />
        <EntryInvitationAcceptView
          onAccept={vi.fn(async () => {})}
          onDecline={vi.fn(async () => {})}
          onOpenCompetition={vi.fn()}
          onRetry={vi.fn()}
          platformLabel={() => "PlayStation"}
          state={{ kind: "ready", preview }}
        />
      </I18nProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Aceptar e inscribir equipo" }));
    expect(screen.getByText("Escribe el nombre de tu equipo.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "switch-locale" }));

    expect(await screen.findByRole("button", { name: "Accept and register team" })).toBeTruthy();
    expect(screen.getByText("Enter your team name.")).toBeTruthy();
    expect(screen.queryByText("Escribe el nombre de tu equipo.")).toBeNull();
  });
});
