import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { PlayerProfileAttributes } from "./player-profile-attributes.tsx";
import { PlayerProfileEvolutionChart } from "./player-profile-evolution-chart.tsx";

export function PlayerProfileCharts({
  dateFormat,
  numberFormat,
  percentFormat,
  profile,
  t,
}: {
  readonly dateFormat: Intl.DateTimeFormat;
  readonly numberFormat: Intl.NumberFormat;
  readonly percentFormat: Intl.NumberFormat;
  readonly profile: PlayerGameProfileDto;
  readonly t: Translator;
}) {
  return (
    <>
      <PlayerProfileEvolutionChart
        dateFormat={dateFormat}
        numberFormat={numberFormat}
        profile={profile}
        t={t}
      />

      <PlayerProfileAttributes
        numberFormat={numberFormat}
        percentFormat={percentFormat}
        profile={profile}
        t={t}
      />
    </>
  );
}
