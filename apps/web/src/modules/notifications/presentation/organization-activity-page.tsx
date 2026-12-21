"use client";

import { useState } from "react";
import type { CompetitionDto } from "@futrob/api-contracts";
import { OperatorActivityPage } from "./competition-activity-page.tsx";
import type { OrganizationActivitySearch } from "./activity-filters.ts";

export function OrganizationActivityPage({
  organizationId,
  competitions = [],
  name,
  search,
  onChange,
}: {
  readonly organizationId: string;
  readonly name?: string;
  readonly competitions?: readonly CompetitionDto[];
  readonly search?: OrganizationActivitySearch;
  readonly onChange?: (search: OrganizationActivitySearch) => void;
}) {
  const [local, setLocal] = useState<OrganizationActivitySearch>({});
  const current = search ?? local;
  const change = onChange ?? setLocal;
  return (
    <OperatorActivityPage
      access="server"
      organizationId={organizationId}
      name={name}
      competitionId={current.competition}
      search={current}
      onChange={({ filter }) => change({ ...current, filter })}
      organization={{
        competitions,
        grouped: current.view === "competition",
        onGroup: (grouped) => change({ ...current, view: grouped ? "competition" : undefined }),
        onSelect: (competition) => change({ ...current, competition }),
      }}
    />
  );
}
