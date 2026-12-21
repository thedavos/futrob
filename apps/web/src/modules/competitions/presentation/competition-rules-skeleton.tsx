import * as stylex from "@stylexjs/stylex";
import { applyStyles, Skeleton, typography } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { styles } from "./competition-rules-page.styles.ts";

const bones = stylex.create({
  format: { width: "55%", height: "2.75rem" },
  tabs: { width: "12rem", height: "2.5rem" },
  row: { width: "100%", height: "2rem" },
  scores: { width: "100%", height: "4.5rem" },
});
export function CompetitionRulesSkeleton({ t }: { readonly t: Translator }) {
  return (
    <div aria-busy="true" {...applyStyles(styles.stack)}>
      <section {...applyStyles(styles.hero, styles.section)}>
        <h2 {...applyStyles(typography.caption, styles.muted)}>{t("competitionRules.summary")}</h2>
        <Skeleton className={bones.format} />
      </section>
      <Skeleton className={bones.tabs} />
      <div {...applyStyles(styles.columns)}>
        <div {...applyStyles(styles.stage)}>
          <section {...applyStyles(styles.section)}>
            <h2 {...applyStyles(typography.subtitle, styles.heading)}>
              {t("competitionRules.encounters")}
            </h2>
            <Skeleton className={bones.row} />
          </section>
          <section {...applyStyles(styles.section)}>
            <h2 {...applyStyles(typography.subtitle, styles.heading)}>
              {t("competitionRules.points")}
            </h2>
            <Skeleton className={bones.scores} />
          </section>
          <section {...applyStyles(styles.section)}>
            <h2 {...applyStyles(typography.subtitle, styles.heading)}>
              {t("competitionRules.reschedule.title")}
            </h2>
            <Skeleton className={bones.row} />
            <Skeleton className={bones.row} />
            <Skeleton className={bones.row} />
            <Skeleton className={bones.row} />
          </section>
        </div>
        <div {...applyStyles(styles.box, styles.stack)}>
          <h2 {...applyStyles(typography.subtitle, styles.heading)}>
            {t("competitionRules.common")}
          </h2>
          <Skeleton className={bones.scores} />
          <Skeleton className={bones.row} />
          <Skeleton className={bones.scores} />
        </div>
      </div>
    </div>
  );
}
