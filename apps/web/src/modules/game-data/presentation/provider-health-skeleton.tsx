import { applyStyles, Skeleton } from "@futrob/ui";
import { styles } from "./provider-health-page.styles.ts";

export function ProviderHealthSkeleton() {
  return (
    <>
      <Skeleton aria-hidden {...applyStyles(styles.boardLoading)} />
      <div aria-hidden>
        <Skeleton {...applyStyles(styles.resultsLoading)} />
        <div {...applyStyles(styles.events)}>
          <Skeleton {...applyStyles(styles.resultsLoading)} />
          <Skeleton {...applyStyles(styles.resultsLoading)} />
        </div>
      </div>
      <Skeleton aria-hidden {...applyStyles(styles.rowLoading)} />
      <div aria-hidden>
        <Skeleton {...applyStyles(styles.rowLoading)} />
        <Skeleton {...applyStyles(styles.rowLoading)} />
        <Skeleton {...applyStyles(styles.rowLoading)} />
      </div>
    </>
  );
}
