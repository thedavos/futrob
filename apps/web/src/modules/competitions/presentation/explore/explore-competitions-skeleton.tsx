import { applyStyles, LoadingIndicator, Card, Skeleton } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./explore-competitions-page.styles.ts";

export function ExploreCompetitionsSkeleton() {
  const { t } = useI18n();
  return (
    <>
      <LoadingIndicator label={t("player.competitions.explore.loading")} />
      <div aria-busy="true" {...applyStyles(styles.grid)}>
        {Array.from({ length: 4 }, (_, index) => (
          <Card className={styles.skeletonCard} key={index}>
            <Skeleton {...applyStyles(styles.skeletonTitle)} />
            <Skeleton {...applyStyles(styles.skeletonLine)} />
            <Skeleton {...applyStyles(styles.skeletonMeta)} />
            <Skeleton {...applyStyles(styles.skeletonAction)} />
          </Card>
        ))}
      </div>
    </>
  );
}
