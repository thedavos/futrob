import type { ReactNode } from "react";
import {
  applyStyles,
  LoadingIndicator,
  EmptyState,
  type EmptyStateProps,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  Heading,
  Skeleton,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { MembersSectionState } from "./organization-members-model.ts";
import { styles } from "./organization-members-sections.styles.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

export function MembersEmptyState({
  title,
  description,
  visual,
  action,
}: {
  readonly title: string;
  readonly description: string;
  readonly visual?: EmptyStateProps["visual"];
  readonly action?: ReactNode;
}) {
  return (
    <div {...applyStyles(styles.placeholder)}>
      <EmptyState visual={visual}>
        <EmptyStateCopy>
          <Heading as="h3" className={typography.title}>
            {title}
          </Heading>
          <EmptyStateDescription className={styles.emptyCopy}>{description}</EmptyStateDescription>
        </EmptyStateCopy>
        {action ? <EmptyStateActions>{action}</EmptyStateActions> : null}
      </EmptyState>
    </div>
  );
}

export function MembersSectionFeedback({
  state,
  area,
}: {
  readonly state: Exclude<MembersSectionState<never>, { kind: "data" }>;
  readonly area: "list" | "invitations";
}) {
  const { t } = useI18n();
  switch (state.kind) {
    case "loading":
      return (
        <div {...applyStyles(styles.skeletons)}>
          <LoadingIndicator label={t(`organizations.members.${area}.loading`)} />
          <Skeleton {...applyStyles(styles.skeletonLabel)} aria-hidden="true" />
          {[0, 1, 2, 3].map((row) => (
            <div key={row} aria-hidden="true" {...applyStyles(styles.skeletonRow)}>
              <Skeleton {...applyStyles(styles.skeletonLine)} />
              <Skeleton {...applyStyles(styles.skeletonLine)} />
              <Skeleton {...applyStyles(styles.skeletonLine)} />
            </div>
          ))}
        </div>
      );
    case "error":
      return (
        <div {...applyStyles(styles.placeholder)}>
          <RetryAlert
            message={t(`organizations.members.${area}.error`)}
            retry={state.retry}
            t={t}
          />
        </div>
      );
    case "denied":
      return (
        <MembersEmptyState
          title={t("organizations.members.deniedTitle")}
          description={t(`organizations.members.${area}.denied`)}
        />
      );
    case "unavailable":
      return (
        <MembersEmptyState
          title={t(`organizations.members.${area}.unavailableTitle`)}
          description={t(`organizations.members.${area}.unavailable`)}
        />
      );
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}

export function MembersRefreshNotice<T>({
  state,
}: {
  readonly state: Extract<MembersSectionState<T>, { kind: "data" }>;
}) {
  const { t } = useI18n();
  if (state.refresh.kind === "pending")
    return <LoadingIndicator label={t("organizations.members.refreshing")} />;
  if (state.refresh.kind !== "error") return null;
  return (
    <RetryAlert
      message={t("organizations.members.refreshFailed")}
      retry={state.refresh.retry}
      t={t}
      variant="warning"
    />
  );
}
