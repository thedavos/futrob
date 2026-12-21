// @vitest-environment jsdom

import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  AcceptRosterInvitationRequest,
  AcceptRosterInvitationResponse,
} from "@futrob/api-contracts";
import { buildRosterInvitationShareUrl } from "@futrob/sdk";
import { futrobApiError } from "@futrob/sdk/testing";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { AcceptRosterInvitationForm } from "./accept-roster-invitation-form.tsx";

const accepted: AcceptRosterInvitationResponse = {
  id: "membership-1",
  organizationId: "org-1",
  competitionId: "comp-1",
  teamId: "team-1",
  playerProfileId: "profile-1",
  gameAccountId: null,
  role: "player",
  createdAt: "2026-08-14T22:00:00.000Z",
};

type TestNavigateInput = {
  readonly to: string;
  readonly search?: Record<string, string | undefined>;
};

const mocks = vi.hoisted(() => ({
  accept:
    vi.fn<(input: AcceptRosterInvitationRequest) => Promise<AcceptRosterInvitationResponse>>(),
  navigate: vi.fn<(input: TestNavigateInput) => Promise<void>>(),
}));

vi.mock("./teams-browser-client.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./teams-browser-client.ts")>();
  return {
    ...actual,
    teamsBrowserClient: {
      ...actual.teamsBrowserClient,
      acceptRosterInvitation: (input: AcceptRosterInvitationRequest) => mocks.accept(input),
    },
  };
});

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children?: ReactNode; to: string }) => (
    <a href={props.to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => mocks.navigate,
  useRouter: () => undefined,
}));

afterEach(() => {
  cleanup();
  mocks.accept.mockReset();
  mocks.navigate.mockReset();
});

describe("AcceptRosterInvitationForm", () => {
  function setup() {
    render(
      <PresentationTestProvider initialLocale="es">
        <QueryTestProvider>
          <AcceptRosterInvitationForm />
        </QueryTestProvider>
      </PresentationTestProvider>,
    );
    return screen.getByRole("textbox");
  }
  it("extracts the code from a shared roster link and waits for confirmation", async () => {
    mocks.accept.mockResolvedValue(accepted);
    const input = setup();
    fireEvent.change(input, {
      target: {
        value: buildRosterInvitationShareUrl(location.origin, "Roster_42-x") + "?src=share",
      },
    });
    expect(mocks.accept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Unirme a la plantilla" }));
    await waitFor(() =>
      expect(mocks.accept).toHaveBeenCalledExactlyOnceWith({ token: "Roster_42-x" }),
    );
    expect(screen.getByText(/Te uniste a la plantilla/)).toBeTruthy();
  });

  it("offers the competition form without redeeming or forwarding the pasted link", async () => {
    const input = setup();
    fireEvent.change(input, { target: { value: location.origin + "/invitations/accept/sample" } });
    expect(screen.getByRole("link", { name: "Ir a Aceptar invitación" })).toHaveAttribute(
      "href",
      "/invitations/accept",
    );
    expect(screen.getByRole("button", { name: "Unirme a la plantilla" })).toBeDisabled();
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it("rejects links from other sites", async () => {
    const input = setup();
    fireEvent.change(input, {
      target: { value: "https://other.test/roster-invitations/accept/example" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unirme a la plantilla" }));
    expect(await screen.findByText(/Revisa el código/)).toBeTruthy();
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it.each([
    ["teams.roster_full", /plantilla está completa/],
    ["teams.roster_locked", /plantilla está cerrada/],
    ["teams.roster_invitation_expired", /invitación caducó/],
    ["teams.roster_competition_conflict", /otro equipo/],
  ] as const)("keeps the draft and explains %s", async (code, message) => {
    mocks.accept.mockRejectedValueOnce(futrobApiError(400, code));
    const input = setup();
    fireEvent.change(input, { target: { value: "example" } });
    fireEvent.click(screen.getByRole("button", { name: "Unirme a la plantilla" }));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(input).toHaveValue("example");
    fireEvent.click(screen.getByRole("button", { name: "Borrar código o enlace" }));
    expect(input).toHaveValue("");
    expect(screen.queryByText(message)).toBeNull();
  });

  it("accepts a typed token through the mutation, not a query", async () => {
    mocks.accept.mockResolvedValue(accepted);
    render(
      <PresentationTestProvider initialLocale="es">
        <QueryTestProvider>
          <AcceptRosterInvitationForm />
        </QueryTestProvider>
      </PresentationTestProvider>,
    );
    fireEvent.change(screen.getByLabelText("Código o enlace de plantilla"), {
      target: { value: "typed-token" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unirme a la plantilla" }));
    await waitFor(() => expect(mocks.accept).toHaveBeenCalledTimes(1));
    expect(mocks.accept).toHaveBeenCalledWith({ token: "typed-token" });
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith(expect.objectContaining({ to: "/player" })),
    );
  });

  it("renders English labels and validation when locale is en", async () => {
    render(
      <PresentationTestProvider initialLocale="en">
        <QueryTestProvider>
          <AcceptRosterInvitationForm />
        </QueryTestProvider>
      </PresentationTestProvider>,
    );

    expect(screen.getByLabelText("Roster code or link")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Join roster" }));
    expect(await screen.findByText("Enter the invitation link or code.")).toBeTruthy();
    expect(screen.queryByText("Don't have an account?")).toBeNull();
  });
});
