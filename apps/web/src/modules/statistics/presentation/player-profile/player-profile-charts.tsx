import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import { profileLayout } from "./player-profile-layout.ts";
import { applyStyles } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { PlayerProfileAttributes } from "./player-profile-attributes.tsx";
import { PlayerProfileEvolutionChart } from "./player-profile-evolution-chart.tsx";
import { PlayerProfileFormChart } from "./player-profile-form-chart.tsx";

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
      <div {...applyStyles(profileLayout.charts)}>
        <PlayerProfileEvolutionChart
          dateFormat={dateFormat}
          numberFormat={numberFormat}
          profile={profile}
          t={t}
        />
        <PlayerProfileFormChart percentFormat={percentFormat} profile={profile} t={t} />
      </div>
      <PlayerProfileAttributes
        numberFormat={numberFormat}
        percentFormat={percentFormat}
        profile={profile}
        t={t}
      />
    </>
  );
}
