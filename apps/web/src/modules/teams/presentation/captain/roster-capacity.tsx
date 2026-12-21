import {
  applyStyles,
  Caption,
  Progress,
  ProgressIndicator,
  ProgressTrack,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./my-team-roster.styles.ts";

export function RosterCapacity({ used, max }: { readonly used: number; readonly max: number }) {
  const { t } = useI18n();
  const capacity = t("captain.team.capacity", { used, max });
  return (
    <div {...applyStyles(styles.capacity)}>
      <div {...applyStyles(styles.line, styles.spread)}>
        <strong {...applyStyles(typography.body, styles.emphasis)}>{capacity}</strong>
        <Caption as="span">
          {used >= max
            ? t("captain.stats.spotsFull")
            : t("captain.stats.spotsLeft", { count: max - used })}
        </Caption>
      </div>
      <Progress
        aria-label={t("captain.stats.spots")}
        aria-valuetext={capacity}
        value={Math.min(used, max)}
        max={max}
      >
        <ProgressTrack className={[styles.track, max <= 32 && styles.segments(max)]}>
          <ProgressIndicator />
        </ProgressTrack>
      </Progress>
    </div>
  );
}
