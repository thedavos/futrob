import type { ReactNode } from "react";
import type { CompetitionTeamManagementDetailResponse } from "@futrob/api-contracts";
import { applyStyles } from "@futrob/ui";
import { RosterCapacity } from "./roster-capacity.tsx";
import { styles } from "./roster-summary.styles.ts";

export function RosterSummary({
  detail,
  club,
}: Readonly<{
  detail: CompetitionTeamManagementDetailResponse;
  club?: ReactNode;
}>) {
  const { team, roster } = detail;
  return (
    <section aria-label={team.name} {...applyStyles(styles.summary, !!club && styles.withClub)}>
      <RosterCapacity used={roster.memberCount} max={roster.maxSize} />
      {club && <div {...applyStyles(styles.club)}>{club}</div>}
    </section>
  );
}
