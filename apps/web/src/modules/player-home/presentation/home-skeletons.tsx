import * as stylex from "@stylexjs/stylex";
import { applyStyles, Card, Skeleton } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { HomeKpiSkeletonGroup } from "@/shared/presentation/stats/home-kpi.tsx";

const styles = stylex.create({
  panel: { minHeight: "19.5rem", width: "100%", borderRadius: "var(--corner-xl)" },
  lead: { padding: "1rem", display: "grid", gap: "1rem" },
  label: { height: "1rem", width: "100%" },
  name: { height: "1.75rem", width: "60%" },
  metrics: { display: "grid", gridTemplateColumns: "1.38fr 1fr 1fr", gap: "0.75rem" },
  value: { height: "4rem", width: "100%" },
  score: { height: "1.5rem", width: "80%", marginInline: "auto" },
  button: { height: "var(--control-height-touch)", width: "100%" },
  row: { height: "1.25rem", marginBlock: "0.875rem", width: "100%" },
  match: { height: "6.5rem", width: "100%" },
  form: { display: "grid", gap: "0.75rem" },
});

export type HomeSkeletonKind = "panel" | "lead" | "match" | "form" | "row";
export function HomeSkeleton({ kind }: { readonly kind: HomeSkeletonKind }) {
  const { t } = useI18n();
  if (kind === "form")
    return (
      <div {...applyStyles(styles.form)}>
        <Skeleton className={styles.label} />
        <HomeKpiSkeletonGroup label={t("player.statistics.summary")} />
        <Skeleton className={styles.label} />
      </div>
    );
  if (kind !== "lead") return <Skeleton className={styles[kind]} />;
  return (
    <Card className={styles.lead} aria-hidden>
      <Skeleton className={styles.label} />
      <Skeleton className={styles.name} />
      <div {...applyStyles(styles.metrics)}>
        <Skeleton className={styles.value} />
        <Skeleton className={styles.value} />
        <Skeleton className={styles.value} />
      </div>
      <Skeleton className={styles.score} />
      <Skeleton className={styles.button} />
    </Card>
  );
}
