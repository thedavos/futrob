import type { ReactNode } from "react";
import type { CompetitionSanctionDto } from "@futrob/api-contracts";
import { MOBILE_PERMISSION } from "@/modules/authorization/permissions";
import { useCompetitionSanctions, type CompetitionScope } from "./competition-queries";
import { AccessGate, ReadState, useCompetitionCopy } from "./competition-read-frame";

export function activeDefeatEncounter(sanction: CompetitionSanctionDto) {
  return sanction.type === "administrative_defeat" &&
    sanction.targetType === "team" &&
    !sanction.revocation
    ? sanction.encounterId
    : null;
}

type ReadProps = {
  scope: CompetitionScope;
  children: (sanctions: CompetitionSanctionDto[]) => ReactNode;
};

export function SanctionsRead({ scope, children }: ReadProps) {
  const copy = useCompetitionCopy();
  return (
    <AccessGate
      scope={scope}
      permission={MOBILE_PERMISSION.competitionsSanctionsRead}
      loadingLabel={copy.sanctions.loading}
      forbidden={copy.forbidden}
    >
      <FreshSanctions scope={scope}>{children}</FreshSanctions>
    </AccessGate>
  );
}

function FreshSanctions({ scope, children }: ReadProps) {
  const query = useCompetitionSanctions(scope);
  const copy = useCompetitionCopy();
  // A cached reason or shortcut cannot stand in for a current authorized read.
  const data = query.fetchStatus !== "idle" || query.isError ? undefined : query.data;
  return (
    <ReadState query={{ ...query, data }} copy={copy.sanctions}>
      {({ sanctions }) =>
        children(sanctions.filter((s) => s.competitionId === scope.competitionId))
      }
    </ReadState>
  );
}
