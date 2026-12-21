import { MatchScore } from "@/shared/presentation/match-score.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import type { EncounterViewDto } from "@futrob/api-contracts";
import { applyStyles, Text, vis } from "@futrob/ui";
import type { TeamScore } from "@futrob/sdk";
import { styles } from "./encounter-page.styles.ts";

export type Formats = {
  readonly kickoff: Intl.DateTimeFormat;
  readonly day: Intl.DateTimeFormat;
  readonly longKickoff: Intl.DateTimeFormat;
  readonly clock: Intl.DateTimeFormat;
};

export function TeamScoreLine({
  score,
  view,
}: {
  readonly score: TeamScore;
  readonly view: EncounterViewDto;
}) {
  const scoreText = `${score.home}–${score.away}`;
  return (
    <div {...applyStyles(styles.scoreLine)}>
      <Text tone="default" weight="semibold" className={styles.scoreHome}>
        {view.home.name}
      </Text>
      <span>
        <span {...applyStyles(vis.srOnly)}>{scoreText}</span>
        <span aria-hidden="true">
          <MatchScore home={score.home} away={score.away} size="inline" />
        </span>
      </span>
      <Text tone="default" weight="semibold" className={styles.scoreAway}>
        {view.away.name}
      </Text>
    </div>
  );
}

export function encounterFormats(locale: Locale, timeZone: string): Formats {
  return {
    day: getDateTimeFormat(locale, {
      timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
    longKickoff: getDateTimeFormat(locale, {
      timeZone,
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    }),
    kickoff: getDateTimeFormat(locale, {
      timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }),
    clock: getDateTimeFormat(locale, {
      timeZone,
      hourCycle: "h23",
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}
