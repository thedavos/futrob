import { useRouter, useLocalSearchParams } from "expo-router";
import { MOBILE_PERMISSION } from "@/modules/authorization/permissions";
import { nativeRoute } from "@/modules/identity/native-route";
import { usePreloadMatchCenter } from "@/modules/match-center/match-center-query";
import { useContextAccess } from "@/modules/navigation/use-context-access";
import { Button, Card, EmptyState, Text } from "@/ui";
import { activeDefeatEncounter, SanctionsRead } from "./sanctions-read";
import {
  CompetitionStackScreen,
  competitionHref,
  formatDateTime,
  useCompetitionCopy,
  useCompetitionScope,
} from "./competition-read-frame";

export function SanctionsScreen() {
  const { sanctions } = useCompetitionCopy();
  return (
    <CompetitionStackScreen title={sanctions.title}>
      <SanctionsList />
    </CompetitionStackScreen>
  );
}

function SanctionsList() {
  const scope = useCompetitionScope();
  const { sanctions: copy, locale } = useCompetitionCopy();
  const router = useRouter();
  const readOnly = useLocalSearchParams<{ view?: string }>().view === "player";
  const preload = usePreloadMatchCenter();
  const access = useContextAccess({ kind: "competition", ...scope });
  return (
    <SanctionsRead scope={scope}>
      {(sanctions) =>
        sanctions.length === 0 ? (
          <EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
        ) : (
          sanctions.map((sanction) => {
            const encounterId = activeDefeatEncounter(sanction);
            const team = sanction.teamName ?? copy.team;
            const target =
              sanction.targetType === "player"
                ? `${sanction.playerName ?? copy.player} · ${team}`
                : team;
            const amount = sanction.pointsDeducted ?? sanction.suspensionMatches;
            const revoked = sanction.revocation;
            return (
              <Card key={sanction.id}>
                <Text role="label">{target}</Text>
                <Text>
                  {copy.types[sanction.type]}
                  {amount !== null ? ` · ${amount}` : ""}
                </Text>
                <Text role="caption" color="muted-foreground">
                  {!revoked ? `${copy.active} · ` : null}
                  {formatDateTime(sanction.imposedAt, locale)}
                </Text>
                <Text>{sanction.reason}</Text>
                {revoked ? (
                  <Text role="caption">
                    {copy.revoked} · {formatDateTime(revoked.revokedAt, locale)} · {revoked.reason}
                  </Text>
                ) : null}
                {encounterId ? <Text role="caption">{copy.defeatHint}</Text> : null}
                {!readOnly &&
                encounterId &&
                access?.has(MOBILE_PERMISSION.encountersResultsApprove) ? (
                  <Button
                    variant="outline"
                    label={copy.officialize}
                    onIntent={() => preload({ ...scope, encounterId })}
                    onPress={() => {
                      const path = `/encounters/${encodeURIComponent(encounterId)}?administrative=administrative_defeat&loser=${encodeURIComponent(sanction.teamId)}&originType=sanction&originId=${encodeURIComponent(sanction.id)}`;
                      router.push(nativeRoute(competitionHref(scope, path)));
                    }}
                  />
                ) : null}
              </Card>
            );
          })
        )
      }
    </SanctionsRead>
  );
}
