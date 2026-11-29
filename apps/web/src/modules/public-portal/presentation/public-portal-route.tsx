import type { ReactNode } from "react";
import { notFound, useRouter } from "@tanstack/react-router";
import type { PortalRead } from "./public-portal-model.ts";
import { PortalError } from "./public-portal-states.tsx";

/** What a section loader hands its component: a 404 already became the portal's not-found page. */
export type SectionRead<T> = Exclude<PortalRead<T>, { readonly status: "not_found" }>;

/** Thrown by a portal loader so the router never caches a failed read as loader data. */
export const PORTAL_UNAVAILABLE = "public_portal.unavailable";

/**
 * A section read that answers 404 means the competition stopped being public between reads, so
 * the whole portal answers not found instead of showing an empty section.
 */
export function sectionRead<T>(read: PortalRead<T>): SectionRead<T> {
  if (read.status === "not_found") throw notFound();
  return read;
}

/**
 * The data of a section that renders nothing without it. A failure is thrown instead of returned:
 * the router keeps successful loader data for its `staleTime` (and a hover preload for its
 * `preloadStaleTime`), but reloads an errored match on the next visit, so a transient 5xx is not
 * replayed after the API recovers.
 */
export function sectionData<T>(read: PortalRead<T>): T {
  const section = sectionRead(read);
  if (section.status === "error") throw new Error(PORTAL_UNAVAILABLE);
  return section.data;
}

/**
 * Loaders that degrade a failed read into partial data (the layout's calendar, the Cover's
 * standings) cannot throw on a real visit. A preload can: a failed preload is dropped, so the click
 * reads again instead of opening on a failure cached while the visitor hovered.
 */
export function rejectDegradedPreload(
  preload: boolean,
  reads: readonly { readonly status: string }[],
): void {
  if (preload && reads.some((read) => read.status === "error")) {
    throw new Error(PORTAL_UNAVAILABLE);
  }
}

/** Renders a section's data, or a retryable error that reruns the route loaders. */
export function PortalSectionRead<T>({
  children,
  read,
}: {
  readonly children: (data: T) => ReactNode;
  readonly read: SectionRead<T>;
}) {
  const router = useRouter();
  if (read.status === "error") return <PortalError onRetry={() => void router.invalidate()} />;
  return children(read.data);
}

/** `errorComponent` of a section route: retrying reruns the errored loaders. */
export function PortalSectionError() {
  const router = useRouter();
  return <PortalError onRetry={() => void router.invalidate()} />;
}
