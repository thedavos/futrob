import { applyStyles, Skeleton, vis } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./plan-admin.styles.ts";

export function PlanAdminSkeleton() {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.stack)}>
      <h2 {...applyStyles(vis.srOnly)}>{t("billing.admin.queue.title")}</h2>
      <div aria-hidden {...applyStyles(styles.line)}>
        <Skeleton {...applyStyles(styles.orgBone)} />
        <Skeleton {...applyStyles(styles.orgBone)} />
      </div>
      <Skeleton {...applyStyles(styles.toolsBone)} />
      <div aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} {...applyStyles(styles.row, styles.item, styles.skeletonRow)}>
            <Skeleton {...applyStyles(styles.bone)} />
            <Skeleton {...applyStyles(styles.orgBone)} />
            <span {...applyStyles(styles.date)}>
              <Skeleton {...applyStyles(styles.orgBone)} />
            </span>
            <Skeleton {...applyStyles(styles.orgBone)} />
          </div>
        ))}
      </div>
    </div>
  );
}
