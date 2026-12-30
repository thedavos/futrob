import { futrobApiError } from "@futrob/sdk/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { RedeemInvitationResponse } from "@futrob/api-contracts";
import {
  acceptInvitationLink,
  dismissInvitationLinkAccept,
  getInvitationLinkAccept,
  resetInvitationLinkAcceptForTests,
  retryInvitationLinkAccept,
  startInvitationLinkAccept,
  subscribeInvitationLinkAccept,
} from "./invitation-link-accept.ts";
import { clearPendingInvitation, peekPendingInvitation } from "./onboarding-draft.ts";
import { clearSession, saveSession } from "./session-store.ts";
import type { GateResult } from "./session-gate.ts";

const accepted: RedeemInvitationResponse = {
  organizationId: "org-1",
  organizationName: "Liga",
  role: "member",
  competitionId: "comp-1",
  competitionName: "Copa",
  competitionRole: "player",
  destination: { kind: "competition", organizationId: "org-1", competitionId: "comp-1" },
};

const acceptedOrganizationStaff: RedeemInvitationResponse = {
  organizationId: "org-1",
  organizationName: "Liga",
  role: "staff",
  competitionId: null,
  competitionName: null,
  competitionRole: null,
  destination: { kind: "organization", organizationId: "org-1" },
};

const readyGate: GateResult = {
  kind: "ready",
  route: "/player",
  destination: { kind: "personal" },
};

const mocks = vi.hoisted(() => ({
  accept: vi.fn(async (_input: { token: string }) => accepted),
  resolveSessionGate: vi.fn(),
}));

vi.mock("@/modules/api/futrob-client", () => ({
  getFutrobClient: () => ({
    organizations: { redeemInvitation: mocks.accept },
  }),
}));

vi.mock("./session-gate", () => ({
  resolveSessionGate: () => mocks.resolveSessionGate(),
}));

beforeEach(() => {
  mocks.accept.mockReset();
  mocks.accept.mockResolvedValue(accepted);
  mocks.resolveSessionGate.mockReset();
  mocks.resolveSessionGate.mockResolvedValue(readyGate);
});

afterEach(async () => {
  resetInvitationLinkAcceptForTests();
  await clearPendingInvitation();
  await clearSession();
});

describe("acceptInvitationLink", () => {
  it("treats an already-accepted invitation as success and returns the competition route", async () => {
    mocks.accept.mockResolvedValue(accepted);
    await expect(acceptInvitationLink("already-accepted")).resolves.toEqual({
      route: "/orgs/org-1/competitions/comp-1",
      redeemed: true,
    });
    expect(mocks.accept).toHaveBeenCalledTimes(1);
    expect(await peekPendingInvitation()).toBeNull();
  });

  it("redeems an organization staff invitation and returns the organization route (#565)", async () => {
    mocks.accept.mockResolvedValueOnce(acceptedOrganizationStaff);
    await expect(acceptInvitationLink("org-staff-token")).resolves.toEqual({
      route: "/orgs/org-1",
      redeemed: true,
    });
    expect(mocks.accept).toHaveBeenCalledExactlyOnceWith({ token: "org-staff-token" });
    expect(await peekPendingInvitation()).toBeNull();
  });

  it("does not POST when the session still needs login or onboarding", async () => {
    mocks.resolveSessionGate.mockResolvedValue({
      kind: "login",
      route: "/(auth)/login",
    } satisfies GateResult);
    await expect(acceptInvitationLink("pending-token")).resolves.toEqual({
      route: "/(auth)/login",
      redeemed: false,
    });
    expect(mocks.accept).not.toHaveBeenCalled();
    expect(await peekPendingInvitation()).toBe("pending-token");
  });
});

describe("startInvitationLinkAccept", () => {
  it("POSTs once across concurrent starts, resubscribe, and retry-less remount", async () => {
    mocks.accept.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(accepted), 20)),
    );
    startInvitationLinkAccept("link-token");
    startInvitationLinkAccept("link-token");
    const unsubscribe = subscribeInvitationLinkAccept("link-token", () => undefined);
    unsubscribe();
    subscribeInvitationLinkAccept("link-token", () => undefined);
    startInvitationLinkAccept("link-token");

    await vi.waitFor(() => {
      expect(getInvitationLinkAccept("link-token")).toEqual({
        status: "ready",
        route: "/orgs/org-1/competitions/comp-1",
        redeemed: true,
      });
    });
    expect(mocks.accept).toHaveBeenCalledTimes(1);
    expect(mocks.accept).toHaveBeenCalledWith({ token: "link-token" });
  });

  it("evicts an intermediate onboarding redirect on unmount so returning in the same session redeems (#565)", async () => {
    mocks.resolveSessionGate
      .mockResolvedValueOnce({
        kind: "onboarding",
        route: "/(onboarding)/welcome",
        status: {
          completed: false,
          completedAt: null,
          version: null,
          path: null,
          currentStep: "intention",
        },
      } satisfies GateResult)
      .mockResolvedValueOnce(readyGate);
    mocks.accept.mockResolvedValueOnce(acceptedOrganizationStaff);

    const unsubscribe = subscribeInvitationLinkAccept("onboarding-org-tok", () => undefined);
    await vi.waitFor(() => {
      expect(getInvitationLinkAccept("onboarding-org-tok")).toEqual({
        status: "ready",
        route: "/(onboarding)/welcome",
        redeemed: false,
      });
    });
    expect(mocks.accept).not.toHaveBeenCalled();

    // Leaving the route to finish onboarding evicts the intermediate redirect snapshot.
    unsubscribe();
    expect(getInvitationLinkAccept("onboarding-org-tok")).toEqual({ status: "idle" });

    // Returning in the same session now redeems the organization invitation.
    const onReady = vi.fn();
    const unsubscribeAfter = subscribeInvitationLinkAccept(
      "onboarding-org-tok",
      () => undefined,
      onReady,
    );
    await vi.waitFor(() => {
      expect(getInvitationLinkAccept("onboarding-org-tok")).toEqual({
        status: "ready",
        route: "/orgs/org-1",
        redeemed: true,
      });
    });
    expect(mocks.accept).toHaveBeenCalledExactlyOnceWith({ token: "onboarding-org-tok" });
    expect(onReady).toHaveBeenCalledExactlyOnceWith({
      route: "/orgs/org-1",
      redeemed: true,
    });
    expect(await peekPendingInvitation()).toBeNull();
    unsubscribeAfter();
  });

  it("clears persisted pending token on terminal failures (expired/revoked) while keeping explicit retry and exit (#565)", async () => {
    mocks.accept
      .mockRejectedValueOnce(futrobApiError(400, "organizations.invitation_expired"))
      .mockResolvedValueOnce(accepted);

    startInvitationLinkAccept("expired-link");
    await vi.waitFor(() => {
      expect(getInvitationLinkAccept("expired-link")).toEqual({ status: "error" });
    });
    expect(await peekPendingInvitation()).toBeNull();

    retryInvitationLinkAccept("expired-link");
    await vi.waitFor(() => {
      expect(getInvitationLinkAccept("expired-link")).toEqual({
        status: "ready",
        route: "/orgs/org-1/competitions/comp-1",
        redeemed: true,
      });
    });
    expect(mocks.accept).toHaveBeenCalledTimes(2);
  });

  it.each([
    [new Error("gate"), { status: "error" }],
    [
      futrobApiError(409, "organizations.invitation_invalid"),
      { status: "error", reason: "invalid" },
    ],
  ] as const)(
    "preserves the link for explicit retry after %s and clears on dismiss",
    async (failure, expected) => {
      mocks.accept.mockRejectedValueOnce(failure).mockResolvedValueOnce(accepted);
      startInvitationLinkAccept("link-token");
      await vi.waitFor(() => {
        expect(getInvitationLinkAccept("link-token")).toEqual(expected);
      });
      startInvitationLinkAccept("link-token");
      expect(mocks.accept).toHaveBeenCalledTimes(1);

      expect(await peekPendingInvitation()).toBe("link-token");
      retryInvitationLinkAccept("link-token");
      await vi.waitFor(() => {
        expect(getInvitationLinkAccept("link-token")).toEqual({
          status: "ready",
          route: "/orgs/org-1/competitions/comp-1",
          redeemed: true,
        });
      });
      expect(mocks.accept).toHaveBeenLastCalledWith({ token: "link-token" });
      expect(await peekPendingInvitation()).toBeNull();
      expect(mocks.accept).toHaveBeenCalledTimes(2);

      mocks.accept.mockRejectedValueOnce(failure);
      retryInvitationLinkAccept("link-token");
      await vi.waitFor(() => {
        expect(getInvitationLinkAccept("link-token")).toEqual(expected);
      });
      await dismissInvitationLinkAccept("link-token");
      expect(await peekPendingInvitation()).toBeNull();
      expect(getInvitationLinkAccept("link-token")).toEqual({ status: "idle" });
    },
  );

  it("accepts again for the next account after a session change", async () => {
    await saveSession({
      token: "token-ana",
      user: { id: "actor-ana", name: "Ana", email: "ana@club.mx" },
    });
    startInvitationLinkAccept("link-token");
    await vi.waitFor(() => {
      expect(getInvitationLinkAccept("link-token").status).toBe("ready");
    });

    await saveSession({
      token: "token-beto",
      user: { id: "actor-beto", name: "Beto", email: "beto@club.mx" },
    });
    expect(getInvitationLinkAccept("link-token")).toEqual({ status: "idle" });
    startInvitationLinkAccept("link-token");

    await vi.waitFor(() => {
      expect(getInvitationLinkAccept("link-token").status).toBe("ready");
    });
    expect(mocks.accept).toHaveBeenCalledTimes(2);
  });
});
