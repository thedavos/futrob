import type { ManualCandidateDto, ManualPlayerLineDto } from "@futrob/api-contracts";
import { applyStyles, Caption, Text } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { useManualResultsContext } from "./manual-results-context.tsx";
import { PLAYER_STATS, TEAM_SIDES } from "./manual-results-model.ts";
import { styles } from "./manual-results.styles.ts";

/** «Cargado por Cuervos FC · 15 sept, 20:40», or by the organization. */
export function capturedBy(candidate: ManualCandidateDto, timeZone: string, t: Translator) {
  const team = TEAM_SIDES.map((side) => candidate[side]).find(
    ({ teamId }) => teamId === candidate.capturedByTeamId,
  );
  return t("encounter.manual.captured", {
    author: team?.name ?? t("encounter.manual.captured.organizer"),
    time: getDateTimeFormat(t.locale, {
      timeZone,
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(candidate.capturedAt)),
  });
}

/**
 * Who scored, assisted and was booked in a result typed in by hand, and who entered it.
 * Renders nothing while the competition runs on EA.
 */
export function ManualResultDetail({
  candidateKey,
  timeZone,
}: {
  readonly candidateKey: string | null;
  readonly timeZone: string;
}) {
  const { t } = useI18n();
  const manual = useManualResultsContext();
  const candidate = candidateKey ? manual?.candidateFor(candidateKey) : null;
  if (!manual?.data || !candidate) return null;
  const { data } = manual;
  return (
    <div {...applyStyles(styles.detail)}>
      {data.playerStatsEnabled ? (
        candidate.players.length === 0 ? (
          <Caption as="p">{t("encounter.manual.line.noPlayers")}</Caption>
        ) : (
          TEAM_SIDES.map((side) => {
            const lines = candidate.players.filter(
              ({ teamId }) => teamId === candidate[side].teamId,
            );
            if (lines.length === 0) return null;
            const nameOf = (line: ManualPlayerLineDto) =>
              data[side].roster.find(
                ({ playerProfileId }) => playerProfileId === line.playerProfileId,
              )?.displayName ?? t("encounter.manual.players.unnamed");
            return (
              <div key={side}>
                <Text as="p" look="label">
                  {candidate[side].name}
                </Text>
                <ul {...applyStyles(styles.lines)}>
                  {lines.map((line) => {
                    const events = PLAYER_STATS.filter((stat) => line[stat] > 0).map((stat) =>
                      t(`encounter.manual.line.${stat}`, { count: line[stat] }),
                    );
                    return (
                      <li key={line.playerProfileId}>
                        <Text as="span">
                          {nameOf(line)}:{" "}
                          {events.length > 0
                            ? events.join(" · ")
                            : t("encounter.manual.line.played")}
                        </Text>
                      </li>
                    );
                  })}
                  <li>
                    <Caption as="span">
                      {t("encounter.manual.line.appearances", { count: lines.length })}
                    </Caption>
                  </li>
                </ul>
              </div>
            );
          })
        )
      ) : null}
      <Caption as="p">{capturedBy(candidate, timeZone, t)}</Caption>
    </div>
  );
}
