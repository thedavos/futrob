// @vitest-environment jsdom

import { QueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { AcceptInvitationRequest, RedeemInvitationResponse } from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { AcceptInvitationForm } from "./accept-invitation-form.tsx";

type TestNavigateInput = {
  readonly to: string;
  readonly params?: Record<string, string>;
};

const mocks = vi.hoisted(() => ({
  useSession: vi.fn().mockReturnValue({ data: null }),
  accept: vi.fn<(input: AcceptInvitationRequest) => Promise<RedeemInvitationResponse>>(),
  navigate: vi.fn<(input: TestNavigateInput) => Promise<void>>(),
}));

vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: { useSession: mocks.useSession },
}));

vi.mock("./organizations-browser-client.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./organizations-browser-client.ts")>();
  return {
    ...actual,
    organizationsBrowserClient: {
      ...actual.organizationsBrowserClient,
      acceptInvitation: (input: AcceptInvitationRequest) => mocks.accept(input),
    },
  };
});

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
  useRouter: () => undefined,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  mocks.accept.mockReset();
  mocks.useSession.mockReturnValue({ data: null });
  mocks.navigate.mockReset();
  vi.useRealTimers();
});

describe("AcceptInvitationForm", () => {
  function setup() {
    render(
      <PresentationTestProvider initialLocale="es">
        <QueryTestProvider>
          <AcceptInvitationForm />
        </QueryTestProvider>
      </PresentationTestProvider>,
    );
    return screen.getByRole("textbox", { name: "Código o enlace de invitación" });
  }
  it("only redeems the extracted code after confirmation and opens the competition", async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    mocks.accept.mockResolvedValueOnce({
      organizationId: "o1",
      organizationName: "Liga",
      role: "member",
      competitionId: "c1",
      competitionName: "Copa",
      competitionRole: "player",
      destination: { kind: "competition", organizationId: "o1", competitionId: "c1" },
    });
    const input = setup();
    fireEvent.change(input, {
      target: { value: window.location.origin + "/invitations/accept/Example_1?source=test" },
    });
    expect(await screen.findByText("Enlace reconocido. Confirma para unirte.")).toBeTruthy();
    expect(mocks.accept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Aceptar invitación" }));
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "/orgs/$orgId/competitions/$competitionId",
          params: { orgId: "o1", competitionId: "c1" },
        }),
      ),
    );
    expect(mocks.accept).toHaveBeenCalledExactlyOnceWith({ token: "Example_1" });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: queryKeys.organizations.postAuthDestination(),
    });
  });
  it("keeps the entered code and explains verification on an unverified account", async () => {
    mocks.useSession.mockReturnValue({ data: { user: { emailVerified: false } } });
    mocks.accept.mockRejectedValueOnce(futrobApiError(409, "organizations.invitation_invalid"));
    const input = setup();
    fireEvent.change(input, { target: { value: "Example_1" } });
    fireEvent.click(screen.getByRole("button", { name: "Aceptar invitación" }));
    expect(await screen.findByText(/vuelve a esta pestaña para reintentar/)).toBeTruthy();
    expect(input).toHaveValue("Example_1");
    expect(mocks.accept).toHaveBeenCalledTimes(1);
  });

  it("keeps foreign links out of the API and clears the field", async () => {
    const input = setup();
    fireEvent.change(input, {
      target: { value: "https://example.org/invitations/accept/example" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aceptar invitación" }));
    expect(await screen.findByText(/Revisa el código/)).toBeTruthy();
    expect(mocks.accept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Borrar código o enlace" }));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });
  it("reads the clipboard only on request and allows manual entry when denied", async () => {
    const readText = vi
      .fn()
      .mockRejectedValueOnce(new Error("denied"))
      .mockResolvedValueOnce("  Example_2  ");
    vi.stubGlobal("navigator", { clipboard: { readText } });
    const input = setup();
    const paste = screen.getByRole("button", { name: "Pegar" });
    expect(readText).not.toHaveBeenCalled();
    fireEvent.click(paste);
    expect(await screen.findByText(/Pega el contenido manualmente/)).toBeTruthy();
    expect(input).toHaveFocus();
    fireEvent.click(paste);
    await waitFor(() => expect(input).toHaveValue("Example_2"));
    expect(mocks.accept).not.toHaveBeenCalled();
  });
  it("keeps the entered token while retry is blocked", async () => {
    mocks.accept.mockRejectedValueOnce(
      futrobApiError(429, "api.rate_limited", { retryAfterSeconds: 2 }),
    );
    render(
      <PresentationTestProvider initialLocale="es">
        <QueryTestProvider>
          <AcceptInvitationForm />
        </QueryTestProvider>
      </PresentationTestProvider>,
    );

    const input = screen.getByRole("textbox", { name: "Código o enlace de invitación" });
    fireEvent.change(input, { target: { value: "competition-token" } });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole("button", { name: "Aceptar invitación" }));

    expect(await screen.findByText("Podrás reintentar en 2 s.")).toBeTruthy();
    expect(input).toHaveValue("competition-token");
    expect(screen.getByRole("button", { name: "Reintentar en 2 s" })).toBeDisabled();

    void act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByRole("button", { name: "Aceptar invitación" })).not.toBeDisabled();
  });

  it("renders English labels, validation, and rate limit copy when locale is en", async () => {
    mocks.accept.mockRejectedValueOnce(
      futrobApiError(429, "api.rate_limited", { retryAfterSeconds: 3 }),
    );
    render(
      <PresentationTestProvider initialLocale="en">
        <QueryTestProvider>
          <AcceptInvitationForm />
        </QueryTestProvider>
      </PresentationTestProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));
    expect(await screen.findByText("Enter a code or paste the invitation link.")).toBeTruthy();

    fireEvent.change(screen.getByRole("textbox", { name: "Invitation code or link" }), {
      target: { value: "competition-token" },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    expect(await screen.findByText("You've reached the temporary invitation limit.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry in 3s" })).toBeDisabled();
  });

  it.each(["staff", "member"] as const)(
    "redeems a pasted organization %s link or raw code and navigates to the organization (#565)",
    async (role) => {
      mocks.accept.mockResolvedValueOnce({
        organizationId: "org-staff-1",
        organizationName: "Liga Staff",
        role,
        competitionId: null,
        competitionName: null,
        competitionRole: null,
        destination: { kind: "organization", organizationId: "org-staff-1" },
      });
      const input = setup();
      fireEvent.change(input, {
        target: {
          value:
            role === "staff"
              ? `${window.location.origin}/invitations/accept/OrgStaffToken_1`
              : "OrgMemberCode_1",
        },
      });
      fireEvent.click(screen.getByRole("button", { name: "Aceptar invitación" }));

      await waitFor(() =>
        expect(mocks.navigate).toHaveBeenCalledWith(
          expect.objectContaining({
            to: "/orgs/$orgId",
            params: { orgId: "org-staff-1" },
            replace: true,
          }),
        ),
      );
      expect(mocks.accept).toHaveBeenCalledExactlyOnceWith({
        token: role === "staff" ? "OrgStaffToken_1" : "OrgMemberCode_1",
      });
    },
  );

  it("clears Procesando… and explains staff limit errors when redemption fails with 402 (#565)", async () => {
    mocks.accept.mockRejectedValueOnce(futrobApiError(402, "organizations.staff_limit_reached"));
    const input = setup();
    fireEvent.change(input, { target: { value: "OrgStaffToken_2" } });
    fireEvent.click(screen.getByRole("button", { name: "Aceptar invitación" }));

    expect(
      await screen.findByText("La organización alcanzó el límite de staff de su plan."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aceptar invitación" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Procesando…" })).toBeNull();
  });
});
