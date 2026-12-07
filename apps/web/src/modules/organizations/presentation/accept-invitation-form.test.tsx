// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  AcceptCompetitionInvitationResponse,
  AcceptInvitationRequest,
} from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { AcceptInvitationForm } from "./accept-invitation-form.tsx";

type TestNavigateInput = {
  readonly to: string;
  readonly params?: Record<string, string>;
};

const mocks = vi.hoisted(() => ({
  accept: vi.fn<(input: AcceptInvitationRequest) => Promise<AcceptCompetitionInvitationResponse>>(),
  navigate: vi.fn<(input: TestNavigateInput) => Promise<void>>(),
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

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));

afterEach(() => {
  cleanup();
  mocks.accept.mockReset();
  mocks.navigate.mockReset();
  vi.useRealTimers();
});

describe("AcceptInvitationForm", () => {
  it("keeps the entered token while retry is blocked", async () => {
    mocks.accept.mockRejectedValueOnce(
      futrobApiError(429, "api.rate_limited", { retryAfterSeconds: 2 }),
    );
    render(
      <I18nProvider initialLocale="es">
        <QueryTestProvider>
          <AcceptInvitationForm />
        </QueryTestProvider>
      </I18nProvider>,
    );

    const input = screen.getByRole("textbox", { name: "Código de invitación" });
    fireEvent.change(input, { target: { value: "competition-token" } });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole("button", { name: "Unirme a la competición" }));

    expect(await screen.findByText("Podrás reintentar en 2 s.")).toBeTruthy();
    expect(input).toHaveValue("competition-token");
    expect(screen.getByRole("button", { name: "Reintentar en 2 s" })).toBeDisabled();

    void act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByRole("button", { name: "Unirme a la competición" })).not.toBeDisabled();
  });

  it("renders English labels, validation, and rate limit copy when locale is en", async () => {
    mocks.accept.mockRejectedValueOnce(
      futrobApiError(429, "api.rate_limited", { retryAfterSeconds: 3 }),
    );
    render(
      <I18nProvider initialLocale="en">
        <QueryTestProvider>
          <AcceptInvitationForm />
        </QueryTestProvider>
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Join competition" }));
    expect(await screen.findByText("Enter the invitation code.")).toBeTruthy();

    fireEvent.change(screen.getByRole("textbox", { name: "Invitation code" }), {
      target: { value: "competition-token" },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole("button", { name: "Join competition" }));

    expect(await screen.findByText("You've reached the temporary invitation limit.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry in 3s" })).toBeDisabled();
  });
});
