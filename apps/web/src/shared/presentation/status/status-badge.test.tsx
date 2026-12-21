// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StatusBadge } from "./status-badge.tsx";
import {
  COMPETITION_STATUS_BADGE,
  DISPUTE_STATUS_BADGE,
  ENTRY_STATUS_BADGE,
  INVITATION_STATUS_BADGE,
  ENCOUNTER_STATUS_BADGE,
  PLAN_STATUS_BADGE,
  SANCTION_STATUS_BADGE,
  statusBadgeSpec,
} from "./status-badge-maps.ts";

afterEach(cleanup);

describe("StatusBadge", () => {
  it("keeps approved reserved strictly for official encounter results", () => {
    for (const spec of [
      ...Object.values(ENTRY_STATUS_BADGE),
      ...Object.values(INVITATION_STATUS_BADGE),
    ]) {
      expect(spec.variant).not.toBe("approved");
    }
    for (const spec of Object.values(COMPETITION_STATUS_BADGE)) {
      expect(spec.variant).not.toBe("approved");
    }
    for (const spec of Object.values(DISPUTE_STATUS_BADGE)) {
      expect(spec.variant).not.toBe("approved");
    }
    for (const spec of Object.values(SANCTION_STATUS_BADGE)) {
      expect(spec.variant).not.toBe("approved");
    }
    for (const spec of Object.values(PLAN_STATUS_BADGE)) {
      expect(spec.variant).not.toBe("approved");
    }
    expect(ENCOUNTER_STATUS_BADGE.official.variant).toBe("approved");
    expect(ENCOUNTER_STATUS_BADGE.scheduled.variant).not.toBe("approved");
    expect(ENCOUNTER_STATUS_BADGE.awaiting_result.variant).not.toBe("approved");
  });

  it("renders localized Spanish and English copy with a decorative icon cue", () => {
    const { rerender } = render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <StatusBadge domain="competition" status="published" />
        <StatusBadge domain="encounter" status="official" />
        <StatusBadge domain="dispute" status="disputed" />
        <StatusBadge domain="sanction" status="active" />
        <StatusBadge domain="plan" status="past_due" />
        <StatusBadge domain="invitation" status="accepted" appearance="inline" />
      </I18nProvider>,
    );

    expect(screen.getByText("Aceptada")).toBeTruthy();
    const published = screen.getByText("Publicada").closest("[data-slot='badge']");
    expect(published?.getAttribute("data-variant")).toBe("primary");
    expect(published?.querySelector("svg[aria-hidden='true']")).toBeTruthy();

    const official = screen.getByText("Resultado oficial").closest("[data-slot='badge']");
    expect(official?.getAttribute("data-variant")).toBe("approved");
    expect(official?.querySelector("svg[aria-hidden='true']")).toBeTruthy();

    expect(
      screen.getByText("En disputa").closest("[data-slot='badge']")?.getAttribute("data-variant"),
    ).toBe("destructive");
    expect(
      screen.getByText("Vigente").closest("[data-slot='badge']")?.getAttribute("data-variant"),
    ).toBe("warning");
    expect(
      screen
        .getByText("Pago pendiente")
        .closest("[data-slot='badge']")
        ?.getAttribute("data-variant"),
    ).toBe("warning");

    rerender(
      <I18nProvider initialLocale="en" key="en" persistLocale={async () => undefined}>
        <StatusBadge domain="competition" status="published" />
        <StatusBadge domain="encounter" status="official" />
        <StatusBadge domain="dispute" status="disputed" />
        <StatusBadge domain="sanction" status="active" />
        <StatusBadge domain="plan" status="past_due" />
        <StatusBadge domain="invitation" status="accepted" appearance="inline" />
      </I18nProvider>,
    );

    expect(screen.getByText("Accepted")).toBeTruthy();
    expect(screen.getByText("Published")).toBeTruthy();
    expect(screen.getByText("Official result")).toBeTruthy();
    expect(screen.getByText("In dispute")).toBeTruthy();
    expect(screen.getByText("Active")).toBeTruthy();
    expect(screen.getByText("Payment due")).toBeTruthy();
  });

  it("keeps the localized label override and status cue in dense rows", () => {
    render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <StatusBadge
          domain="plan"
          appearance="inline"
          label="Prueba hasta el 12 oct 2026"
          status="trialing"
        />
      </I18nProvider>,
    );

    const badge = screen.getByText("Prueba hasta el 12 oct 2026").closest("[data-slot='badge']");
    expect(badge?.getAttribute("data-variant")).toBe(
      statusBadgeSpec({ domain: "plan", status: "trialing" }).variant,
    );
    expect(badge?.querySelector("svg[aria-hidden='true']")).toBeTruthy();
  });
});
