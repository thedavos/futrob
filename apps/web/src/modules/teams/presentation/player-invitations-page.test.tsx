// @vitest-environment jsdom

import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  ListMyRosterInvitationsResponse,
  ListMyEntryInvitationsResponse,
  RespondToRosterInvitationResponse,
} from "@futrob/api-contracts";
import { daysFromNowIso } from "@futrob/shared-kernel";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { PlayerInvitationsPage } from "./player-invitations-page.tsx";
import {
  playerRosterInvitationsFixture,
  rosterInvitationInboxItemFixture,
} from "./player-story-fixtures.ts";

const listMyEntryInvitations = vi
  .fn<() => Promise<ListMyEntryInvitationsResponse>>()
  .mockResolvedValue({ invitations: [] });
const listMyRosterInvitations = vi.fn<() => Promise<ListMyRosterInvitationsResponse>>();
const respondToRosterInvitation =
  vi.fn<
    (invitationId: string, input: { action: string }) => Promise<RespondToRosterInvitationResponse>
  >();

vi.mock("./teams-browser-client.ts", () => ({
  teamsBrowserClient: {
    listMyRosterInvitations: () => listMyRosterInvitations(),
    respondToRosterInvitation: (invitationId: string, input: { action: string }) =>
      respondToRosterInvitation(invitationId, input),
  },
}));

vi.mock("@/modules/competitions/presentation/entry-invitations-browser-client.ts", () => ({
  listMyEntryInvitations: () => listMyEntryInvitations(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

const pending = playerRosterInvitationsFixture([
  rosterInvitationInboxItemFixture({ invitationId: "invitation-sirius", clubName: "Sirius FC" }),
]);

const competition = {
  id: "winter",
  status: "pending",
  message: null,
  createdAt: daysFromNowIso(-1),
  expiresAt: null,
  competition: {
    id: "cup",
    organizationId: "org",
    name: "Copa de Invierno",
    platform: "playstation",
    gameEdition: "FC 26",
  },
} as const;

function renderPage(locale: Locale = "es") {
  return render(
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <QueryTestProvider>
        <PlayerInvitationsPage />
      </QueryTestProvider>
    </I18nProvider>,
  );
}

describe("PlayerInvitationsPage responses", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("features the earliest expiry, opens another team and searches both sources", async () => {
    listMyRosterInvitations.mockResolvedValue(
      playerRosterInvitationsFixture([
        ...pending.invitations,
        rosterInvitationInboxItemFixture({
          invitationId: "past",
          clubName: "Vencida FC",
          expiresAt: daysFromNowIso(-1),
        }),
        rosterInvitationInboxItemFixture({
          invitationId: "first",
          clubName: "Maderas FC",
          expiresAt: daysFromNowIso(1),
        }),
      ]),
    );
    listMyEntryInvitations.mockResolvedValueOnce({ invitations: [competition] });
    renderPage();
    expect(await screen.findByRole("heading", { name: "Maderas FC" })).toBeVisible();
    expect(screen.getByRole("tab", { name: /Pendientes/ })).toHaveTextContent("3");
    fireEvent.click(screen.getByRole("button", { name: /Sirius FC/ }));
    expect(await screen.findByRole("dialog", { name: /Sirius FC/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "invierno" } });
    expect(screen.getByRole("link", { name: /Ver invitación/ })).toBeVisible();
    expect(screen.queryByText("Maderas FC")).toBeNull();
    fireEvent.change(search, { target: { value: "otro" } });
    fireEvent.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    fireEvent.click(screen.getByRole("tab", { name: "Historial" }));
    expect(await screen.findByText("Vencida FC")).toBeVisible();
    expect(screen.queryByText("Copa de Invierno")).toBeNull();
    expect(screen.queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
  });

  it("does not show an empty inbox while competition invitations are loading or pending", async () => {
    listMyRosterInvitations.mockResolvedValue({ invitations: [] });
    let resolve!: (result: ListMyEntryInvitationsResponse) => void;
    listMyEntryInvitations.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    renderPage();
    await waitFor(() => expect(listMyRosterInvitations).toHaveBeenCalled());
    expect(screen.queryByText("No tienes invitaciones pendientes")).toBeNull();
    resolve({
      invitations: [competition, { ...competition, id: "expired", expiresAt: daysFromNowIso(-1) }],
    });
    expect(await screen.findByText("Copa de Invierno")).toBeVisible();
    expect(screen.queryByText("No tienes invitaciones pendientes")).toBeNull();
    expect(screen.getByRole("tab", { name: /Pendientes/ })).toHaveTextContent("1");
  });

  it("moves a declined invitation out of pending before the server answers", async () => {
    listMyRosterInvitations.mockResolvedValue(pending);
    respondToRosterInvitation.mockReturnValue(new Promise(() => undefined));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Rechazar invitación" }));
    expect(respondToRosterInvitation).not.toHaveBeenCalled();
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Rechazar invitación",
      }),
    );

    expect(await screen.findByText("No tienes invitaciones pendientes")).toBeTruthy();
    expect(respondToRosterInvitation).toHaveBeenCalledWith("invitation-sirius", {
      action: "decline",
    });
  });

  it("brings the invitation back with an error when the decline fails", async () => {
    listMyRosterInvitations
      .mockResolvedValueOnce(pending)
      .mockReturnValue(new Promise(() => undefined));
    let reject: (error: Error) => void = () => {};
    respondToRosterInvitation.mockReturnValue(
      new Promise((_resolve, rejectRespond) => {
        reject = rejectRespond;
      }),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Rechazar invitación" }));
    expect(respondToRosterInvitation).not.toHaveBeenCalled();
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Rechazar invitación",
      }),
    );
    await screen.findByText("No tienes invitaciones pendientes");
    reject(new Error("network"));

    expect(
      await screen.findByText("No pudimos registrar tu respuesta. Inténtalo de nuevo."),
    ).toBeTruthy();
    expect(screen.queryByText("No tienes invitaciones pendientes")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Rechazar invitación" }).hasAttribute("disabled"),
    ).toBe(false);
  });

  it("keeps an accepted invitation pending until the server answers", async () => {
    listMyRosterInvitations.mockResolvedValue(pending);
    respondToRosterInvitation.mockReturnValue(new Promise(() => undefined));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Aceptar invitación" }));
    expect(respondToRosterInvitation).not.toHaveBeenCalled();
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Aceptar invitación" }),
    );

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Aceptar invitación" }).hasAttribute("disabled"),
      ).toBe(true),
    );
    expect(screen.queryByText("No tienes invitaciones pendientes")).toBeNull();
  });

  it("shows RetryAlert when loading invitations fails and recovers on retry", async () => {
    listMyRosterInvitations.mockRejectedValueOnce(new Error("boom")).mockResolvedValue(pending);
    renderPage();

    expect(
      await screen.findByText(
        "No se pudieron cargar las invitaciones. Comprueba la conexión e inténtalo de nuevo.",
      ),
    ).toBeVisible();
    expect(screen.queryByText("No tienes invitaciones pendientes")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(
      await screen.findByRole("region", { name: "Detalle de la invitación de Sirius FC" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("renders list, detail card, badges, and accessible labels in English when locale is en", async () => {
    listMyRosterInvitations.mockResolvedValue(pending);
    renderPage("en");

    expect(await screen.findByRole("region", { name: "Invitations list" })).toBeVisible();
    expect(
      await screen.findByRole("region", { name: "Invitation details from Sirius FC" }),
    ).toBeVisible();
    expect(screen.getByPlaceholderText("Search by club or person")).toBeVisible();
    expect(screen.getByText("Alex Rojas invited you to join as a player.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Accept invitation" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Decline invitation" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Invitation message")).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "Accept invitation" }));
    expect(dialog.getByText("By accepting, you'll join Sirius FC's team on Futrob.")).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(respondToRosterInvitation).not.toHaveBeenCalled();
  });

  it("keeps team invitations visible when competitions fail and retries only that query", async () => {
    listMyRosterInvitations.mockResolvedValue(pending);
    listMyEntryInvitations
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ invitations: [competition] });
    renderPage();
    expect(
      await screen.findByText("No pudimos cargar las invitaciones a competiciones."),
    ).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Sirius FC" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Copa de Invierno")).toBeVisible();
    expect(listMyRosterInvitations).toHaveBeenCalledTimes(1);
  });
});
