import type { NavigateOptions, RegisteredRouter } from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { navigateAfterAuth, toPostAuthRouteTarget } from "./navigate-after-auth.ts";

const organizations = vi.hoisted(() => ({
  resolvePostAuthDestination: vi.fn(),
}));

vi.mock("@/modules/organizations/presentation/organizations-browser-client.ts", () => ({
  organizationsBrowserClient: organizations,
}));

type NavigateFn = (opts: NavigateOptions<RegisteredRouter>) => Promise<void> | void;

beforeEach(() => {
  organizations.resolvePostAuthDestination.mockReset();
});

describe("toPostAuthRouteTarget", () => {
  it("maps every post-auth destination kind to its typed router target", () => {
    expect(toPostAuthRouteTarget({ kind: "organization", organizationId: "org-1" })).toEqual({
      to: "/orgs/$orgId",
      params: { orgId: "org-1" },
    });
    expect(toPostAuthRouteTarget({ kind: "organizationPicker", memberships: [] })).toEqual({
      to: "/orgs",
    });
    expect(toPostAuthRouteTarget({ kind: "personal" })).toEqual({ to: "/player" });
    expect(toPostAuthRouteTarget({ kind: "onboarding" })).toEqual({ to: "/onboarding" });
  });
});

describe("navigateAfterAuth", () => {
  it("prefers a safe redirectTo over default login/signup destinations", async () => {
    const navigate = vi.fn<NavigateFn>();
    const push = vi.fn<(path: string) => void>();

    await navigateAfterAuth({
      kind: "login",
      redirectTo: "/invitations/accept/token-abc",
      navigate,
      router: { history: { push } },
    });

    expect(push).toHaveBeenCalledWith("/invitations/accept/token-abc");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("ignores unsafe redirectTo and sends signup directly to the intention step", async () => {
    const navigate = vi.fn<NavigateFn>();
    const push = vi.fn<(path: string) => void>();

    await navigateAfterAuth({
      kind: "signup",
      redirectTo: "https://evil.example",
      navigate,
      router: { history: { push } },
    });

    expect(push).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledExactlyOnceWith({ to: "/onboarding/intention" });
  });

  it("routes login to the resolved post-auth destination", async () => {
    const navigate = vi.fn<NavigateFn>();
    const push = vi.fn<(path: string) => void>();
    organizations.resolvePostAuthDestination.mockResolvedValue({
      destination: { kind: "organization", organizationId: "org-1" },
      memberships: [],
    });

    await navigateAfterAuth({
      kind: "login",
      redirectTo: undefined,
      navigate,
      router: { history: { push } },
    });

    expect(push).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledExactlyOnceWith({
      to: "/orgs/$orgId",
      params: { orgId: "org-1" },
    });
  });

  it("falls back to /onboarding when resolving the destination rejects", async () => {
    const navigate = vi.fn<NavigateFn>();
    const push = vi.fn<(path: string) => void>();
    organizations.resolvePostAuthDestination.mockRejectedValue(new Error("boom"));

    await navigateAfterAuth({
      kind: "login",
      redirectTo: undefined,
      navigate,
      router: { history: { push } },
    });

    expect(push).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledExactlyOnceWith({ to: "/onboarding" });
  });
});
