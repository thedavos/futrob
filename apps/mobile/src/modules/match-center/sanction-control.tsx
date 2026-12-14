import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { z } from "zod";
import { readVersionOf, winnerAgainst } from "@futrob/sdk";
import { activeDefeatEncounter, SanctionsRead } from "@/modules/competition/sanctions-read";
import { useCompetitionCopy } from "@/modules/competition/competition-read-frame";
import { Text } from "@/ui";
import { canRecordResult, RecordControl } from "./result-controls";
import { teamNameOf, type Ready, type Shared } from "./selection-record";
import type { ReviewIntent } from "./use-match-center";

const sanctionLink = z.object({
  administrative: z.literal("administrative_defeat"),
  originType: z.literal("sanction"),
  originId: z.string().min(1),
  loser: z.string().min(1),
});

export function useSanctionEntry() {
  const parsed = sanctionLink.safeParse(useLocalSearchParams());
  return parsed.success ? parsed.data : null;
}

type Props = Shared & {
  covered: boolean;
  read: Ready<ReviewIntent>;
  entry: z.infer<typeof sanctionLink>;
};

export function SanctionControl({ entry, ...props }: Props) {
  const { view, read, copy } = props;
  const { sanctions } = useCompetitionCopy();
  // A refresh or annulment can restore the action. Only the incoming link opens it automatically.
  const [entryVersion, setEntryVersion] = useState<number | null>(() => readVersionOf(read.view));
  const scope = {
    organizationId: view.competition.organizationId,
    competitionId: view.competition.id,
  };
  const winner = winnerAgainst(entry.loser, {
    homeTeamId: view.home.teamId,
    awayTeamId: view.away.teamId,
    officialMatchCount: view.officialMatchCount,
  });
  if (!canRecordResult(view, read)) return null;
  if (!winner)
    return props.covered ? null : <Text accessibilityRole="alert">{sanctions.unavailable}</Text>;
  return (
    <RecordControl
      {...props}
      linked={{
        trigger: sanctions.officialize,
        openOnEntry: entryVersion === readVersionOf(read.view),
        onClose: () => setEntryVersion(null),
        caption: sanctions.origin(teamNameOf(view, copy)(entry.loser)),
        prefill: {
          kind: "administrative_defeat",
          winningTeamId: winner,
          origin: { type: "sanction", id: entry.originId },
        },
        // Recheck the source before exposing the draft, including after foregrounding.
        authorize: (control) => (
          <SanctionsRead scope={scope}>
            {(rows) => {
              const source = rows.find((s) => s.id === entry.originId);
              return source &&
                source.teamId === entry.loser &&
                activeDefeatEncounter(source) === view.encounterId ? (
                control
              ) : (
                <Text accessibilityRole="alert">{sanctions.unavailable}</Text>
              );
            }}
          </SanctionsRead>
        ),
      }}
    />
  );
}
