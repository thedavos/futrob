import { SectionHeading } from "@/shared/presentation/section-heading.tsx";
import { ChartLineUpIcon, SoccerBallIcon, ChartPolarIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Skeleton } from "@futrob/ui";
import { profileLayout } from "./player-profile-layout.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

const styles = stylex.create({
  skeletonChart: { minHeight: "19.5rem", display: "flex", flexDirection: "column", gap: "1rem" },
  recent: { display: { default: "none", "@container (min-width: 50rem)": "flex" } },
  guides: { display: "grid", flexGrow: 1, alignItems: "center" },
  rule: { height: "1px", width: "100%" },
  marker: { height: "0.625rem", width: "min(36%, 7rem)" },
  chip: { height: "1.5rem", width: "2.5rem" },
  attributes: { minHeight: "18.25rem", display: "grid", gap: "1rem", alignItems: "center" },
});

/**
 * Holds the charts' height while Recharts (lazy, kept out of the initial bundle by
 * `bundle:budget`) downloads, so the attributes below never jump.
 */
export function ChartSectionFallback({ t }: { readonly t: Translator }) {
  return (
    <>
      <div aria-hidden="true" {...applyStyles(profileLayout.charts)}>
        <div {...applyStyles(profileLayout.panel, styles.skeletonChart)}>
          <SectionHeading icon={ChartLineUpIcon} title={t("player.statistics.evolution")} />
          <div {...applyStyles(styles.guides)}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className={styles.rule} />
            ))}
          </div>
          <Skeleton className={styles.marker} />
        </div>
        <div {...applyStyles(profileLayout.panel, styles.skeletonChart, styles.recent)}>
          <SectionHeading icon={SoccerBallIcon} title={t("player.statistics.form.recent")} />
          <div {...applyStyles(styles.guides)}>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} {...applyStyles(profileLayout.header)}>
                <Skeleton className={styles.marker} />
                <Skeleton className={styles.chip} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div aria-hidden="true" {...applyStyles(profileLayout.panel, styles.attributes)}>
        <SectionHeading icon={ChartPolarIcon} title={t("player.statistics.attributes")} />
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} {...applyStyles(profileLayout.header)}>
            <Skeleton className={styles.marker} />
            <Skeleton className={styles.marker} />
          </div>
        ))}
      </div>
    </>
  );
}
