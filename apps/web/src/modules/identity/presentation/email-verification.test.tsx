// @vitest-environment jsdom

import type { ResolvePostAuthDestinationResponse } from "@futrob/api-contracts";
import { QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { AuthRouterDecorator } from "./auth-story-router.tsx";
import { EmailVerificationNotice } from "./email-verification.tsx";

const auth = vi.hoisted(() => ({
  useSession: vi.fn(),
  sendVerificationEmail: vi.fn(),
}));

const organizations = vi.hoisted(() => ({
  resolvePostAuthDestination: vi.fn(),
}));

vi.mock("@/modules/identity/auth-client.ts", () => ({ authClient: auth }));
vi.mock("@/modules/organizations/presentation/organizations-browser-client.ts", () => ({
  organizationsBrowserClient: organizations,
}));

const refetch = vi.fn();

function signedIn(emailVerified: boolean | null, options?: { readonly isPending?: boolean }) {
  auth.useSession.mockReturnValue({
    isPending: options?.isPending ?? false,
    refetch,
    data: emailVerified === null ? null : { user: { email: "ana@example.test", emailVerified } },
  });
}

function resolveDestination(destination: ResolvePostAuthDestinationResponse["destination"]) {
  organizations.resolvePostAuthDestination.mockResolvedValue({
    destination,
    memberships: [],
  });
}

function deferredDestination() {
  let resolve!: (response: ResolvePostAuthDestinationResponse) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<ResolvePostAuthDestinationResponse>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function answer(error: { status: number; code?: string } | null) {
  auth.sendVerificationEmail.mockResolvedValue(
    error === null ? { data: { status: true }, error } : { data: null, error },
  );
}

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  auth.useSession.mockReset();
  auth.sendVerificationEmail.mockReset();
  organizations.resolvePostAuthDestination.mockReset();
  resolveDestination({ kind: "personal" });
  refetch.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EmailVerificationNotice", () => {
  function renderNotice() {
    render(
      <I18nProvider initialLocale="es">
        <EmailVerificationNotice />
      </I18nProvider>,
    );
  }

  it("stays out of the way once the email is verified", () => {
    signedIn(true);
    renderNotice();
    expect(screen.queryByText("Confirma tu correo")).toBeNull();
  });

  it("names the address and sends another link that lands on the web page", async () => {
    signedIn(false);
    answer(null);
    renderNotice();

    expect(screen.getByRole("status")).toHaveTextContent("ana@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Reenviar enlace" }));

    expect(await screen.findByText(/Te enviamos otro enlace/)).toBeTruthy();
    expect(auth.sendVerificationEmail).toHaveBeenCalledWith({
      email: "ana@example.test",
      callbackURL: "/verify-email",
    });
  });

  it("asks to wait when resends are rate limited", async () => {
    signedIn(false);
    answer({ status: 429 });
    renderNotice();

    fireEvent.click(screen.getByRole("button", { name: "Reenviar enlace" }));

    expect(await screen.findByText(/Demasiados intentos/)).toBeTruthy();
  });

  it("refreshes the session when another tab already verified the email", async () => {
    signedIn(false);
    answer({ status: 400, code: "EMAIL_ALREADY_VERIFIED" });
    renderNotice();

    fireEvent.click(screen.getByRole("button", { name: "Reenviar enlace" }));

    await vi.waitFor(() => expect(refetch).toHaveBeenCalled());
  });
});

describe("VerifyEmailResult", () => {
  it("sends an organization-only user to their organization after verifying", async () => {
    signedIn(true);
    resolveDestination({ kind: "organization", organizationId: "org-1" });
    render(<AuthRouterDecorator initialPath="/verify-email" />);

    expect(await screen.findByText("Correo confirmado")).toBeTruthy();
    expect(await screen.findByRole("link", { name: "Ir a Futrob" })).toHaveAttribute(
      "href",
      "/orgs/org-1",
    );
  });

  it("sends a multi-organization user to the organization picker", async () => {
    signedIn(true);
    resolveDestination({ kind: "organizationPicker", memberships: [] });
    render(<AuthRouterDecorator initialPath="/verify-email" />);

    expect(await screen.findByRole("link", { name: "Ir a Futrob" })).toHaveAttribute(
      "href",
      "/orgs",
    );
  });

  it("confirms a verified email and leads a personal user into their player space", async () => {
    signedIn(true);
    resolveDestination({ kind: "personal" });
    render(<AuthRouterDecorator initialPath="/verify-email" />);

    expect(await screen.findByText("Correo confirmado")).toBeTruthy();
    expect(await screen.findByRole("link", { name: "Ir a Futrob" })).toHaveAttribute(
      "href",
      "/player",
    );
  });

  it("leads an account still in onboarding to /onboarding", async () => {
    signedIn(true);
    resolveDestination({ kind: "onboarding" });
    render(<AuthRouterDecorator initialPath="/verify-email" />);

    expect(await screen.findByRole("link", { name: "Ir a Futrob" })).toHaveAttribute(
      "href",
      "/onboarding",
    );
  });

  it("falls back to /onboarding when resolving the destination fails", async () => {
    signedIn(true);
    organizations.resolvePostAuthDestination.mockRejectedValue(new Error("boom"));
    render(<AuthRouterDecorator initialPath="/verify-email" />);

    expect(await screen.findByRole("link", { name: "Ir a Futrob" })).toHaveAttribute(
      "href",
      "/onboarding",
    );
  });

  it("waits while the session or destination is pending instead of flashing /player", async () => {
    signedIn(true, { isPending: true });
    render(<AuthRouterDecorator initialPath="/verify-email" />);

    expect(await screen.findByRole("status")).toHaveTextContent("Verificando tu sesión…");
    expect(screen.queryByRole("link", { name: "Ir a Futrob" })).toBeNull();
    expect(organizations.resolvePostAuthDestination).not.toHaveBeenCalled();

    cleanup();

    signedIn(true);
    organizations.resolvePostAuthDestination.mockReturnValue(new Promise(() => undefined));
    render(<AuthRouterDecorator initialPath="/verify-email" />);

    expect(await screen.findByRole("status")).toHaveTextContent("Verificando tu sesión…");
    expect(screen.queryByRole("link", { name: "Ir a Futrob" })).toBeNull();
  });

  describe("returning in the same tab after the destination was invalidated", () => {
    async function returnAfterInvalidation() {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: false } },
      });
      signedIn(true);
      resolveDestination({ kind: "onboarding" });
      const firstVisit = render(
        <AuthRouterDecorator initialPath="/verify-email" queryClient={queryClient} />,
      );
      expect(await screen.findByRole("link", { name: "Ir a Futrob" })).toHaveAttribute(
        "href",
        "/onboarding",
      );
      firstVisit.unmount();

      await queryClient.invalidateQueries({
        queryKey: queryKeys.organizations.postAuthDestination(),
      });
      const response = deferredDestination();
      organizations.resolvePostAuthDestination.mockReturnValue(response.promise);
      render(<AuthRouterDecorator initialPath="/verify-email" queryClient={queryClient} />);

      expect(await screen.findByRole("status")).toHaveTextContent("Verificando tu sesión…");
      expect(screen.queryByRole("link", { name: "Ir a Futrob" })).toBeNull();
      return { queryClient, response };
    }

    it("waits for the fresh destination and keeps its link while refreshing later", async () => {
      const { queryClient, response } = await returnAfterInvalidation();
      response.resolve({
        destination: { kind: "organization", organizationId: "org-1" },
        memberships: [],
      });
      const link = await screen.findByRole("link", { name: "Ir a Futrob" });
      expect(link).toHaveAttribute("href", "/orgs/org-1");

      const refresh = deferredDestination();
      organizations.resolvePostAuthDestination.mockReturnValue(refresh.promise);
      const refreshed = queryClient.invalidateQueries({
        queryKey: queryKeys.organizations.postAuthDestination(),
      });
      await vi.waitFor(() =>
        expect(organizations.resolvePostAuthDestination).toHaveBeenCalledTimes(3),
      );
      expect(screen.getByRole("link", { name: "Ir a Futrob" })).toBe(link);
      refresh.resolve({ destination: { kind: "personal" }, memberships: [] });
      await refreshed;
      await vi.waitFor(() => expect(link).toHaveAttribute("href", "/player"));
    });

    it("falls back to /onboarding when the refresh fails", async () => {
      const { response } = await returnAfterInvalidation();
      response.reject(new Error("boom"));

      expect(await screen.findByRole("link", { name: "Ir a Futrob" })).toHaveAttribute(
        "href",
        "/onboarding",
      );
    });
  });

  it("sends a signed-out verified visitor to /login without a /player redirect override", async () => {
    signedIn(null);
    render(<AuthRouterDecorator initialPath="/verify-email" />);

    expect(await screen.findByText("Correo confirmado")).toBeTruthy();
    const link = await screen.findByRole("link", { name: "Ir a Futrob" });
    expect(link).toHaveAttribute("href", "/login");
    expect(organizations.resolvePostAuthDestination).not.toHaveBeenCalled();
  });

  it("offers another link for a used or expired one while the email is unverified", async () => {
    signedIn(false);
    answer(null);
    render(<AuthRouterDecorator initialPath="/verify-email?error=TOKEN_EXPIRED" />);

    expect(await screen.findByText("Este enlace ya no sirve")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Enviar otro enlace" }));
    expect(await screen.findByText(/Te enviamos otro enlace/)).toBeTruthy();
    expect(organizations.resolvePostAuthDestination).not.toHaveBeenCalled();
  });

  it("resolves the organization destination for an already-verified link", async () => {
    signedIn(true);
    resolveDestination({ kind: "organization", organizationId: "org-2" });
    render(<AuthRouterDecorator initialPath="/verify-email?error=TOKEN_USED" />);

    expect(await screen.findByText("Tu correo ya está confirmado")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enviar otro enlace" })).toBeNull();
    expect(await screen.findByRole("link", { name: "Ir a Futrob" })).toHaveAttribute(
      "href",
      "/orgs/org-2",
    );
  });

  it("asks a signed-out visitor to sign in without overriding redirectTo", async () => {
    signedIn(null);
    render(<AuthRouterDecorator initialPath="/verify-email?error=INVALID_TOKEN" />);

    const link = await screen.findByRole("link", { name: "Inicia sesión para pedir otro enlace" });
    expect(link).toHaveAttribute("href", "/login");
  });
});
