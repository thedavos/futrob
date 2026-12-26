import type { ResolvePostAuthDestinationResponse } from "@futrob/api-contracts";
import type { NavigateOptions, RegisteredRouter } from "@tanstack/react-router";
import { organizationsBrowserClient } from "@/modules/organizations/presentation/organizations-browser-client.ts";
import { resolveSafeRedirect } from "@/modules/identity/presentation/safe-redirect.ts";

type NavigateFn = (opts: NavigateOptions<RegisteredRouter>) => Promise<void> | void;

type HistoryLike = {
  readonly history: {
    push: (path: string) => void;
  };
};

export type AfterAuthKind = "login" | "signup";

export type PostAuthRouteTarget =
  | { readonly to: "/orgs/$orgId"; readonly params: { readonly orgId: string } }
  | { readonly to: "/orgs" }
  | { readonly to: "/player" }
  | { readonly to: "/onboarding" };

/** Maps the server post-auth destination to a typed TanStack Router target. */
export function toPostAuthRouteTarget(
  destination: ResolvePostAuthDestinationResponse["destination"],
): PostAuthRouteTarget {
  switch (destination.kind) {
    case "organization":
      return { to: "/orgs/$orgId", params: { orgId: destination.organizationId } };
    case "organizationPicker":
      return { to: "/orgs" };
    case "personal":
      return { to: "/player" };
    case "onboarding":
      return { to: "/onboarding" };
  }
}

/** Post-auth navigation policy for the auth tunnel. Forms stay unaware of invite paths. */
export async function navigateAfterAuth(input: {
  readonly kind: AfterAuthKind;
  readonly redirectTo: string | null | undefined;
  readonly navigate: NavigateFn;
  readonly router: HistoryLike;
}): Promise<void> {
  const redirectTo = resolveSafeRedirect(input.redirectTo);
  if (redirectTo) {
    input.router.history.push(redirectTo);
    return;
  }

  if (input.kind === "signup") {
    await input.navigate({ to: "/onboarding/intention" });
    return;
  }

  try {
    const { destination } = await organizationsBrowserClient.resolvePostAuthDestination();
    await input.navigate(toPostAuthRouteTarget(destination));
  } catch {
    await input.navigate({ to: "/onboarding" });
  }
}
