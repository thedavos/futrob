import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { FutrobApiError } from "@futrob/sdk";
import { applyStyles, Card, CardContent, TextLink, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { isActionable } from "./activity-filters.ts";
import { usePendingActivitiesQuery } from "./activity-queries.ts";
import { activityRowView } from "./activity-view.ts";

const styles = stylex.create({
  block: { marginBottom: "1rem" },
  content: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "1rem",
    paddingTop: { default: "0.625rem", [media.lg]: "0.25rem" },
    paddingBottom: { default: "0.625rem", [media.lg]: "0.25rem" },
    paddingInline: "1rem",
  },
  action: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: "var(--control-height-touch)",
    gap: "0.75rem",
  },
  primary: {
    flexGrow: 1,
    flexBasis: "9rem",
    minWidth: 0,
    overflowWrap: "anywhere",
    textDecorationLine: "none",
    color: { default: colors.foreground, ":hover": colors.primary },
  },
  secondary: { textDecorationLine: "none" },
  subtitle: { color: colors.mutedForeground },
  icon: { flexShrink: 0, color: colors.primary },
  copy: {
    display: "flex",
    flexDirection: { default: "column", [media.lg]: "row" },
    alignItems: { default: null, [media.lg]: "center" },
    flexWrap: "wrap",
    columnGap: "0.75rem",
    rowGap: "0.125rem",
  },
});

/** Share the personal queue with the shell. Routine invitations keep their own Home slot. */
export function PlayerPendingAction() {
  const { t } = useI18n();
  const query = usePendingActivitiesQuery({ kind: "mine" });
  if (query.isError) {
    if (query.error instanceof FutrobApiError && [401, 403].includes(query.error.status))
      return null;
    return (
      <div {...applyStyles(styles.block)}>
        <RetryAlert
          message={t("activity.error")}
          retry={() => void query.refetch()}
          t={t}
          variant="warning"
        />
      </div>
    );
  }
  const now = new Date();
  const action = query.data?.activities.find(
    (entry) =>
      entry.audience === "team" &&
      (entry.kind === "selection_confirmation" || entry.kind === "schedule_change") &&
      entry.resourceType === "encounter" &&
      isActionable(entry, now),
  );
  if (!action) return null;
  const view = activityRowView(action, now);
  if (!view.destination) return null;
  const Icon = view.icon;
  return (
    <Card className={styles.block}>
      <CardContent className={styles.content}>
        <TextLink
          className={[styles.action, styles.primary]}
          render={<Link {...view.destination} />}
        >
          <Icon aria-hidden size={22} {...applyStyles(styles.icon)} />
          <span {...applyStyles(styles.copy)}>
            <span>{t(view.titleKey)}</span>
            {view.subtitle ? (
              <span {...applyStyles(typography.caption, styles.subtitle)}>{view.subtitle}</span>
            ) : null}
          </span>
        </TextLink>
        <TextLink
          text="caption"
          className={[styles.action, styles.secondary]}
          render={<Link to="/player/activity" search={{ filter: "pending" }} />}
        >
          {t("activity.viewPending")}
        </TextLink>
      </CardContent>
    </Card>
  );
}
