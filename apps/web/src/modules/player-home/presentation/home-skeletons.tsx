import { HomeKpiSkeletonGroup } from "@/shared/presentation/stats/home-kpi.tsx";
import { SectionHeading } from "@/shared/presentation/section-heading.tsx";
import { SoccerBallIcon, CalendarBlankIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Skeleton } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  panel: {
    minWidth: 0,
    display: "grid",
    gap: "1rem",
    alignContent: "space-between",
    backgroundColor: colors.surface,
    borderRadius: "var(--corner-xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    padding: { default: "1rem", "@container (min-width: 44rem)": "1.5rem" },
  },
  pitch: {
    minHeight: { default: "15rem", "@container (min-width: 44rem)": "19.375rem" },
    backgroundImage:
      "linear-gradient(135deg, transparent 49.75%, color-mix(in oklab, var(--primary) 16%, transparent) 49.75% 50.25%, transparent 50.25%)",
  },
  sides: {
    display: "grid",
    gridTemplateColumns: "repeat(3,minmax(0,1fr))",
    alignItems: "center",
    gap: "0.75rem",
  },
  team: { display: "grid", justifyItems: "center", gap: "0.75rem", minWidth: 0 },
  crest: {
    width: "clamp(2.75rem,10cqi,4.75rem)",
    aspectRatio: "0.9",
    clipPath:
      "polygon(50% 0, 75% 10%, 98% 14%, 91% 65%, 80% 80%, 50% 100%, 20% 80%, 9% 65%, 2% 14%, 25% 10%)",
  },
  label: { height: "0.625rem", width: "min(70%, 6rem)" },
  time: { height: "1.875rem", width: "min(100%, 5rem)" },
  button: { height: "var(--control-height-touch)", width: "100%" },
  row: { display: "flex", alignItems: "center", gap: "0.75rem", minHeight: "3rem" },
  icon: { height: "1.125rem", width: "1.125rem", borderRadius: "var(--corner-full)" },
  detail: { height: "0.5rem", width: "min(24%, 5rem)", marginInlineStart: "auto" },
});

export type HomeSkeletonKind = "panel" | "lead" | "match" | "form" | "row";
export function HomeSkeleton({
  kind,
  latest = false,
}: {
  readonly kind: HomeSkeletonKind;
  readonly latest?: boolean;
}) {
  const { t } = useI18n();
  if (kind === "row")
    return (
      <div aria-hidden {...applyStyles(styles.row)}>
        <Skeleton className={styles.icon} />
        <Skeleton className={styles.label} />
        <Skeleton className={styles.detail} />
      </div>
    );
  if (kind === "form")
    return (
      <div>
        <SectionHeading title={t("player.home.form")} />
        <HomeKpiSkeletonGroup label={t("player.statistics.summary")} />
      </div>
    );
  const compact = kind === "match";
  const team = (
    <div {...applyStyles(styles.team)}>
      {!compact && <Skeleton className={styles.crest} />}
      <Skeleton className={styles.label} />
    </div>
  );
  return (
    <div {...applyStyles(styles.panel, !compact && styles.pitch)}>
      <SectionHeading
        title={t(latest ? "player.home.lastMatch.title" : "player.home.next")}
        icon={latest ? SoccerBallIcon : CalendarBlankIcon}
        end={<Skeleton className={styles.detail} />}
      />
      <div {...applyStyles(styles.sides)}>
        {team}
        <div {...applyStyles(styles.team)}>
          {!compact && <Skeleton className={styles.label} />}
          <Skeleton className={styles.time} />
          {!compact && <Skeleton className={styles.label} />}
        </div>
        {team}
      </div>
      {!compact && <Skeleton className={styles.button} />}
    </div>
  );
}
