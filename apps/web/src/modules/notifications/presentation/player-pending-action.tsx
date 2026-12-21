import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { compareTime, type ClockPort } from "@futrob/shared-kernel";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { FutrobApiError } from "@futrob/sdk";
import { Alert, applyStyles, TextLink, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { NoticeAction } from "@/shared/presentation/action-notice.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { isActionable } from "./activity-filters.ts";
import { usePendingActivitiesQuery } from "./activity-queries.ts";
import { activityRowView } from "./activity-view.ts";

const styles = stylex.create({
  block: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "0.25rem 1rem",
  },
  copy: { display: "grid", gap: "0.125rem", flex: "1 1 18rem", minWidth: 0 },
  actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0 1rem" },
  subtitle: { color: colors.mutedForeground },
  deadline: { color: "var(--warning)" },
});

/** Keep the nearest open deadline first, even if a newer request arrived later. */
export function usePlayerPendingAction(clock?: ClockPort) {
  const query = usePendingActivitiesQuery({ kind: "mine" });
  if (query.isError) {
    if (query.error instanceof FutrobApiError && [401, 403].includes(query.error.status))
      return null;
    return { kind: "error" as const, retry: () => void query.refetch() };
  }
  const now = clock?.now() ?? new Date();
  const action = query.data?.activities
    .filter(
      (entry) =>
        entry.audience === "team" &&
        (entry.kind === "selection_confirmation" || entry.kind === "schedule_change") &&
        entry.resourceType === "encounter" &&
        isActionable(entry, now),
    )
    .sort((a, b) => {
      if (!a.expiresAt) return b.expiresAt ? 1 : 0;
      if (!b.expiresAt) return -1;
      return compareTime(new Date(a.expiresAt), new Date(b.expiresAt));
    })[0];
  if (!action) return null;
  const view = activityRowView(action, now);
  if (!view.destination) return null;
  return {
    kind: "action" as const,
    actionKind: action.kind,
    view,
    destination: view.destination,
    expiresAt: action.expiresAt,
  };
}

export function PlayerPendingAction({
  pending,
}: {
  readonly pending: NonNullable<ReturnType<typeof usePlayerPendingAction>>;
}) {
  const { t, locale } = useI18n();
  if (pending.kind === "error")
    return (
      <RetryAlert message={t("activity.error")} retry={pending.retry} t={t} variant="warning" />
    );
  const { view, destination, expiresAt } = pending;

  return (
    <Alert role="group" variant="primary" icon={view.icon}>
      <div {...applyStyles(styles.block)}>
        <div {...applyStyles(styles.copy)}>
          <strong>
            {t(
              pending.actionKind === "selection_confirmation"
                ? "player.home.pending.selection"
                : "player.home.pending.schedule",
            )}
          </strong>
          {view.subtitle ? (
            <span {...applyStyles(typography.caption, styles.subtitle)}>{view.subtitle}</span>
          ) : null}
          {expiresAt ? (
            <time dateTime={expiresAt} {...applyStyles(typography.caption, styles.deadline)}>
              {t("player.home.respondBy", {
                time: getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
                  new Date(expiresAt),
                ),
              })}
            </time>
          ) : null}
        </div>
        <div {...applyStyles(styles.actions)}>
          <TextLink
            text="caption"
            standalone
            render={<Link to="/player/activity" search={{ filter: "pending" }} />}
          >
            {t("activity.viewPending")}
          </TextLink>
          <NoticeAction role="link" render={<Link {...destination} />}>
            {t(view.titleKey)}
          </NoticeAction>
        </div>
      </div>
    </Alert>
  );
}
