import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type * as stylex from "@stylexjs/stylex";
import type { PublicStandingTableDto } from "@futrob/api-contracts";
import { applyStyles } from "@futrob/ui";
import type { PortalRef } from "./public-portal-model.ts";
import { sharedStyles } from "./public-portal-shared.styles.ts";

type StandingSource = Pick<PublicStandingTableDto, "groupLabel" | "stageKind"> & {
  readonly tableIndex: number;
};

export type PortalStandingTarget = StandingSource & { readonly teamRef: string };

export type PortalDirectorySource = {
  readonly query: string;
  readonly group: string;
  readonly entryKey?: string;
};
export type PortalDirectoryTarget = PortalDirectorySource & { readonly teamRef: string };

// Keep the in-portal return destination out of team URLs and shared links.
declare module "@tanstack/react-router" {
  interface HistoryState {
    portalTeamFrom?: "cover" | "standings";
    portalStanding?: PortalStandingTarget;
    portalDirectory?: PortalDirectoryTarget;
  }
}

/** A return from the profile targets the published row, never the team's rank or name. */
export function focusReturningTeam(item: HTMLElement | null) {
  if (!item) return;
  item.focus({ preventScroll: true });
  item.scrollIntoView?.({ block: "center", inline: "nearest" });
}

/** Crest and name, linked to the team page when the row carries the team's public reference. */
export function PortalTeamIdentity({
  children,
  from,
  directory,
  className,
  portalRef,
  teamRef,
}: {
  readonly children: ReactNode;
  readonly className: stylex.StyleXStyles;
  readonly portalRef?: PortalRef;
  readonly teamRef?: string;
  readonly from?: "cover" | StandingSource;
  readonly directory?: PortalDirectorySource;
}) {
  if (!portalRef || !teamRef) {
    return <div {...applyStyles(className)}>{children}</div>;
  }
  return (
    <Link
      params={{ ...portalRef, teamRef }}
      state={
        directory
          ? { portalDirectory: { ...directory, teamRef } }
          : from && from !== "cover"
            ? { portalTeamFrom: "standings", portalStanding: { ...from, teamRef } }
            : { portalTeamFrom: from }
      }
      to="/$organizationSlug/$competitionKey/teams/$teamRef"
      {...applyStyles(className, sharedStyles.teamLink)}
    >
      {children}
    </Link>
  );
}
