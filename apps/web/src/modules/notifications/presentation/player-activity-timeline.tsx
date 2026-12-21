"use client";

import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CaretDownIcon, ClockIcon, EnvelopeOpenIcon, TrophyIcon } from "@phosphor-icons/react";
import { ActivityCompetitionCover } from "./activity-competition-cover.tsx";
import type { ActivityEntryDto, CompetitionDto } from "@futrob/api-contracts";
import { calendarDaysBetween } from "@futrob/shared-kernel";
import { applyStyles, motion, Heading, Skeleton, TextLink, typography } from "@futrob/ui";
import pitch from "@/assets/background-match.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { activityDayGroup } from "./activity-filters.ts";
import { activityRowView, type ActivityRowView } from "./activity-view.ts";
import { competitionActivityAction, competitionActivityRow } from "./competition-activity-view.ts";
import { styles } from "./player-activity-timeline.styles.ts";

function timelineFormats(locale: string) {
  return {
    time: getDateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    day: getDateTimeFormat(locale, { day: "numeric", month: "long" }),
    short: getDateTimeFormat(locale, { day: "numeric", month: "short" }),
    full: getDateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" }),
  };
}

function actionLabel(view: ActivityRowView) {
  const to = view.destination?.to;
  if (to === "/invitations")
    return view.pending ? "player.home.invitation.action" : "player.home.cta.reviewInvitations";
  if (to === "/entry-invitations/$invitationId") return "player.invitations.competitions.open";
  if (to === "/player/competitions/$competitionId/matches") return "activity.personal.matches";
  if (to === "/player/competitions/$competitionId/team") return "activity.personal.team";
  if (to === "/player/competitions/$competitionId") return "player.competitions.explore.card.view";
  if (view.titleKey === "activity.selection.pending") return "activity.personal.reviewSelection";
  if (view.titleKey === "activity.scheduleChange.pending")
    return "activity.personal.reviewSchedule";
  return "player.matches.openMatch";
}

function detailKey(view: ActivityRowView) {
  if (view.titleKey === "activity.selection.pending") return "activity.personal.selectionDetail";
  if (view.titleKey === "activity.scheduleChange.pending")
    return "activity.personal.scheduleDetail";
  if (view.titleKey === "activity.invitation.pending") return "activity.personal.invitationDetail";
  if (view.titleKey === "activity.entryInvitation.pending") return "activity.personal.entryDetail";
  return null;
}

function TimelineEvent({
  entry,
  view,
  now,
  formats,
  expanded,
  onToggle,
  competition,
  competitions,
}: {
  readonly competitions?: ReadonlyMap<string, CompetitionDto>;
  readonly competition: boolean;
  readonly entry: ActivityEntryDto;
  readonly view: ActivityRowView;
  readonly now: Date;
  readonly formats: ReturnType<typeof timelineFormats>;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const tournament = entry.competitionId ? competitions?.get(entry.competitionId) : undefined;
  const name = tournament?.name ?? entry.subject.competitionName;
  const deadline = view.pending && entry.expiresAt ? new Date(entry.expiresAt) : null;
  const days = deadline ? calendarDaysBetween(now, deadline) : null;
  const detail = competition ? null : detailKey(view);
  const title = competition
    ? view.titleKey
    : view.titleKey === "activity.invitation.pending"
      ? "activity.personal.invitation"
      : view.titleKey === "activity.scheduleChange.pending"
        ? "activity.personal.schedule"
        : view.titleKey;
  return (
    <div
      {...applyStyles(
        styles.card,
        view.pending && styles.pendingCard,
        competition && styles.plainCard,
        competition && expanded && styles.expandedCard,
      )}
    >
      {view.pending && !competition ? (
        <img src={pitch} alt="" data-outline="none" {...applyStyles(styles.pitch)} />
      ) : null}
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        onClick={onToggle}
        {...applyStyles(
          styles.summary,
          competition && styles.compact,
          !!competitions && styles.organization,
        )}
      >
        <span {...applyStyles(styles.copy)}>
          <span {...applyStyles(typography.body, styles.title)}>{t(title)}</span>
          {view.subtitle ? (
            <span {...applyStyles(typography.caption, styles.muted)}>{view.subtitle}</span>
          ) : null}
        </span>
        {competitions ? (
          <span {...applyStyles(typography.caption, styles.league)}>
            {name ? (
              <>
                <span {...applyStyles(styles.cover)}>
                  <ActivityCompetitionCover compact competition={tournament} />
                </span>
                {name}
              </>
            ) : null}
          </span>
        ) : null}
        {view.pending ? (
          <span
            {...applyStyles(typography.caption, styles.status, !!competitions && styles.orgStatus)}
          >
            <span {...applyStyles(styles.pending, !!deadline && styles.hasDeadline)}>
              <span {...applyStyles(styles.dot)} />
              {t("activity.pending")}
            </span>
            {deadline ? (
              <time dateTime={deadline.toISOString()} {...applyStyles(styles.deadline)}>
                <ClockIcon aria-hidden size={14} />
                {days === 0
                  ? t("activity.personal.today", { time: formats.time.format(deadline) })
                  : days === 1
                    ? t("activity.personal.tomorrow", { time: formats.time.format(deadline) })
                    : t("activity.personal.deadline", {
                        date: formats.short.format(deadline),
                        time: formats.time.format(deadline),
                      })}
              </time>
            ) : null}
          </span>
        ) : null}
        <CaretDownIcon
          aria-hidden
          size={14}
          {...applyStyles(styles.caret, expanded && styles.open)}
        />
      </button>
      {expanded ? (
        <div id={id} {...applyStyles(typography.body, styles.detail)}>
          <span>
            {detail
              ? t(detail)
              : t("activity.personal.updated", { time: formats.full.format(view.at) })}
          </span>
          {view.destination ? (
            <TextLink standalone render={<Link {...view.destination} />}>
              {t(competition ? competitionActivityAction(view) : actionLabel(view))}
            </TextLink>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function ActivityTimeline({
  competition = false,
  grouped = false,
  competitions,
  activities,
  now,
}: {
  readonly competition?: boolean;
  readonly grouped?: boolean;
  readonly competitions?: ReadonlyMap<string, CompetitionDto>;
  readonly activities: readonly ActivityEntryDto[];
  readonly now: Date;
}) {
  const { t, locale } = useI18n();
  const [openId, setOpenId] = useState<string | null>(null);
  const formats = timelineFormats(locale);
  const rows = activities.map((entry) => {
    const view = competition ? competitionActivityRow(entry, now) : activityRowView(entry, now);
    return { entry, view, group: activityDayGroup(view.at, now) } as const;
  });
  return (
    <ul aria-label={t("activity.page.title")} {...applyStyles(styles.list, motion.reveal)}>
      {rows.map(({ entry, view, group }, index) => {
        const recent = group === "today" || group === "yesterday";
        const approved = view.titleKey === "activity.decision.entryApproved";
        const Icon = approved
          ? TrophyIcon
          : view.titleKey === "activity.invitation.closed"
            ? EnvelopeOpenIcon
            : view.icon;
        return (
          <li key={view.id}>
            {!grouped && rows[index - 1]?.group !== group ? (
              <Heading
                as="h2"
                className={[typography.body, styles.group, index > 0 && styles.later]}
              >
                {t(`activity.day.${group}`)}
                {recent ? (
                  <span aria-hidden {...applyStyles(typography.caption, styles.muted)}>
                    {formats.day.format(view.at)}
                  </span>
                ) : null}
              </Heading>
            ) : null}
            <div {...applyStyles(styles.row, competition && styles.compactRow)}>
              <div {...applyStyles(styles.track)}>
                {rows[index + 1]?.group === group ? (
                  <span
                    aria-hidden
                    {...applyStyles(styles.line, competition && styles.compactLine)}
                  />
                ) : null}
                <div {...applyStyles(styles.rail, competition && styles.compactRail)}>
                  <time
                    dateTime={entry.lastEventAt}
                    title={formats.full.format(view.at)}
                    {...applyStyles(typography.caption, styles.stamp)}
                  >
                    {formats.time.format(view.at)}
                    {!recent || grouped ? (
                      <span {...applyStyles(typography.caption)}>
                        <br />
                        {formats.short.format(view.at)}
                      </span>
                    ) : null}
                  </time>
                  <span
                    {...applyStyles(
                      styles.icon,
                      competition && styles.smallIcon,
                      grouped && styles.groupedIcon,
                      view.pending && styles.active,
                      (approved ||
                        entry.kind === "official_result" ||
                        (competition && view.titleKey === "activity.matchDispute.closed")) &&
                        styles.success,
                      view.tone === "urgent" && styles.urgent,
                    )}
                  >
                    <Icon aria-hidden size={19} />
                  </span>
                </div>
              </div>
              <TimelineEvent
                competition={competition}
                competitions={competitions}
                entry={entry}
                view={view}
                now={now}
                formats={formats}
                expanded={openId === view.id}
                onToggle={() => setOpenId(openId === view.id ? null : view.id)}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function TimelineSkeleton() {
  return (
    <div aria-hidden {...applyStyles(styles.list)}>
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} {...applyStyles(styles.row)}>
          <div {...applyStyles(styles.rail)}>
            <Skeleton {...applyStyles(styles.icon)} />
          </div>
          <div {...applyStyles(styles.placeholder)}>
            <Skeleton className={styles.subjectBone} />
            <Skeleton className={styles.detailBone} />
          </div>
        </div>
      ))}
    </div>
  );
}
