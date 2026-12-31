import type { CSSProperties, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { hasEncounterPage, type FixtureEncounterView } from "./competition-fixture-view.ts";
import { fixtureReturnSearch } from "./fixture-calendar-search.ts";

type BoxStyle = { readonly className?: string; readonly style?: CSSProperties };

/**
 * An Encounter's box in the calendar and the bracket. It opens the Encounter's page, or stays
 * plain text for a bye, a closed Encounter and a pairing whose Teams are still to be known.
 */
export function EncounterLink({
  children,
  competitionId,
  encounter,
  fromFixture = false,
  label,
  organizationId,
  plainLabel,
  plainStyle,
  style,
}: {
  readonly children: ReactNode;
  readonly organizationId: string;
  readonly competitionId: string;
  readonly encounter: FixtureEncounterView;
  /** The calendar hands over its filters, so going back restores them. */
  readonly fromFixture?: boolean;
  /** Names the link; without it, its text does. */
  readonly label?: string;
  /** Names the box when it is not a link and its text alone is not enough. */
  readonly plainLabel?: string;
  readonly style: BoxStyle;
  readonly plainStyle: BoxStyle;
}) {
  if (!hasEncounterPage(encounter)) {
    return (
      <div
        aria-label={plainLabel}
        role={plainLabel ? "group" : undefined}
        title={plainLabel}
        {...plainStyle}
      >
        {children}
      </div>
    );
  }
  const params = { orgId: organizationId, competitionId, encounterId: encounter.id };
  const to = "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId";
  return fromFixture ? (
    <Link
      aria-label={label}
      from="/orgs/$orgId/competitions/$competitionId/fixture"
      params={params}
      search={fixtureReturnSearch}
      to={to}
      {...style}
    >
      {children}
    </Link>
  ) : (
    <Link aria-label={label} params={params} title={label} to={to} {...style}>
      {children}
    </Link>
  );
}
