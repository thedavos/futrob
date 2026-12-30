import userEvent from "@testing-library/user-event";
import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { clearSession, saveSession } from "./session-store";
import { clearPendingRosterInvitation, pendingRosterInvitation } from "./onboarding-draft";
import { acceptRosterInvitationLink } from "./roster-invitation-link";
import { installFakeApi } from "../../../test/fake-api";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { currentLocation, useRouter } from "../../../test/expo-router";
import { cleanupApp, renderApp } from "../../../test/render-app";

vi.mock("expo-clipboard", () => ({
  getStringAsync: async () => "futrob://roster-invitations/accept/roster-token",
}));

afterEach(async () => {
  cleanupApp();
  await clearSession();
  await clearPendingRosterInvitation();
  vi.unstubAllGlobals();
});

describe("roster deep link", () => {
  it("preserves a link for login", async () => {
    installFakeApi({});
    renderApp("/roster-invitations/accept/roster-token");
    await waitFor(() => expect(currentLocation()?.pathname).toBe("/(auth)/login"));
    expect(await pendingRosterInvitation()).toBe("roster-token");
  });

  it("keeps the link if the session expires during acceptance", async () => {
    await saveSession({
      token: "revoked",
      user: { id: "ana", name: "Ana", email: "ana@example.test" },
    });
    installFakeApi({
      "/identity/onboarding": () =>
        Response.json({
          completed: true,
          completedAt: "2026-01-01T00:00:00.000Z",
          version: 1,
          path: "player",
          currentStep: null,
        }),
      "/roster-invitations/accept": () =>
        Response.json({ code: "api.unauthorized" }, { status: 401 }),
    });
    await expect(acceptRosterInvitationLink("roster-token")).resolves.toBe("/(auth)/login");
    expect(await pendingRosterInvitation()).toBe("roster-token");
  });

  it("resumes after onboarding with the production cache", async () => {
    await saveSession({
      token: "session",
      user: { id: "actor", name: "Ana", email: "ana@example.com" },
    });
    let completed = false;
    const accept = vi.fn(() =>
      Response.json({
        id: "membership",
        organizationId: "org",
        competitionId: "comp",
        teamId: "team",
        playerProfileId: "player",
        gameAccountId: null,
        role: "player",
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
    );
    installFakeApi({
      "/identity/onboarding": () =>
        Response.json({
          completed,
          completedAt: completed ? "2026-01-01T00:00:00.000Z" : null,
          version: 1,
          path: completed ? "player" : null,
          currentStep: null,
        }),
      "/identity/account/deletion": () =>
        Response.json({ deletion: { status: "active" }, blockers: [] }),
      "/organizations/post-auth-destination": () =>
        Response.json({ destination: { kind: "personal" }, memberships: [] }),
      "/roster-invitations/accept": accept,
    });
    renderApp("/roster-invitations/accept/roster-token", {
      queryClient: createMobileQueryClient(),
    });
    await waitFor(() => expect(currentLocation()?.pathname).toBe("/(onboarding)/welcome"));
    expect(accept).not.toHaveBeenCalled();
    completed = true;
    act(() => useRouter().replace("/"));
    await waitFor(() => expect(accept).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(currentLocation()?.pathname).toBe("/player"));
    expect(await pendingRosterInvitation()).toBeNull();
  });

  it.each(["link", "code", "pasted link", "link after session expiry"])(
    "accepts a roster %s and navigates to the player home",
    async (source) => {
      const account = { id: "actor", name: "Ana", email: "ana@example.com" };
      if (source === "link after session expiry") {
        await saveSession({ token: "revoked", user: account });
        installFakeApi({
          "/me/bootstrap": () => Response.json({ code: "api.unauthorized" }, { status: 401 }),
        });
        expect(await acceptRosterInvitationLink("roster-token")).toBe("/(auth)/login");
        expect(await pendingRosterInvitation()).toBe("roster-token");
      }
      await saveSession({ token: "session", user: account });
      const accept = vi.fn((_url: URL, init?: RequestInit) => {
        expect(JSON.parse(String(init?.body))).toEqual({ token: "roster-token" });
        return Response.json({
          id: "membership",
          organizationId: "org",
          competitionId: "comp",
          teamId: "team",
          playerProfileId: "player",
          gameAccountId: null,
          role: "player",
          createdAt: "2026-01-01T00:00:00.000Z",
        });
      });
      installFakeApi({
        "/identity/onboarding": () =>
          Response.json({
            completed: true,
            completedAt: "2026-01-01T00:00:00.000Z",
            version: 1,
            path: "player",
            currentStep: null,
          }),
        "/identity/account/deletion": () =>
          Response.json({ deletion: { status: "active" }, blockers: [] }),
        "/organizations/post-auth-destination": () =>
          Response.json({ destination: { kind: "personal" }, memberships: [] }),
        "/roster-invitations/accept": accept,
      });
      if (source === "link after session expiry") renderApp("/");
      else if (source !== "link") {
        const user = userEvent.setup();
        renderApp("/player/activity");
        await user.click(await screen.findByRole("tab", { name: "Pendiente" }));
        await user.click(await screen.findByRole("button", { name: "Tengo un código de equipo" }));
        const confirm = screen.getByRole("button", { name: "Revisar invitación" });
        expect(confirm).toBeDisabled();
        if (source === "code") {
          await user.type(screen.getByLabelText("Código o enlace"), " roster-token ");
        } else {
          await user.click(screen.getByRole("button", { name: "Pegar" }));
          await screen.findByDisplayValue("futrob://roster-invitations/accept/roster-token");
        }
        expect(accept).not.toHaveBeenCalled();
        await user.click(confirm);
        expect(accept).not.toHaveBeenCalled();
        await user.click(screen.getByRole("button", { name: "Aceptar invitación" }));
      } else renderApp("/roster-invitations/accept/roster-token");
      await waitFor(() => expect(accept).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(currentLocation()?.pathname).toBe("/player"));
      expect(await pendingRosterInvitation()).toBeNull();
    },
  );
  it("tells another player's session to sign in with the invited account", async () => {
    await saveSession({
      token: "session",
      user: { id: "actor", name: "Ana", email: "ana@example.com" },
    });
    installFakeApi({
      "/identity/onboarding": () =>
        Response.json({
          completed: true,
          completedAt: "2026-01-01T00:00:00.000Z",
          version: 1,
          path: "player",
          currentStep: null,
        }),
      "/identity/account/deletion": () =>
        Response.json({ deletion: { status: "active" }, blockers: [] }),
      "/organizations/post-auth-destination": () =>
        Response.json({ destination: { kind: "personal" }, memberships: [] }),
      "/roster-invitations/accept": () =>
        Response.json(
          {
            code: "teams.roster_invitation_forbidden",
            messageKey: "errors.teams.roster_invitation_forbidden",
            requestId: "8ef98de4-a8ab-4e88-a864-b36857421667",
          },
          { status: 403 },
        ),
    });
    renderApp("/roster-invitations/accept/roster-token");

    expect(await screen.findByText("Esta invitación es para otro jugador")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });
});
