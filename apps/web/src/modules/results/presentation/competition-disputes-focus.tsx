import { dataRows } from "@/shared/presentation/data-view/data-rows.styles.ts";
import { useId, useRef } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRightIcon,
  ArrowsDownUpIcon,
  CalendarBlankIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ClockIcon,
  EyeIcon,
  ScalesIcon,
} from "@phosphor-icons/react";
import type { CompetitionDisputeDto } from "@futrob/api-contracts";
import { applyStyles, Button, Caption, typography, vis } from "@futrob/ui";
import stadium from "@/assets/landing-stadium-small.webp";
import { TeamShield } from "@/shared/presentation/competition-team-shield.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { teamName } from "./competition-disputes-filter-bar.tsx";
import { styles } from "./competition-disputes-page.styles.ts";
import { DISPUTE_REVIEW_ANCHOR } from "./dispute-review-anchor.ts";

type CaseProps = { readonly item: CompetitionDisputeDto };

function CaseStatus({ item, compact = false }: CaseProps & { readonly compact?: boolean }) {
  const { t } = useI18n();
  const disputed = item.status === "disputed";
  return (
    <StatusBadge
      domain="dispute"
      status={item.status}
      appearance={compact ? "inline" : "soft"}
      className={compact ? styles.rowStatus : styles.status}
      label={t(disputed ? "disputes.list.status.disputed" : "disputes.list.inReview")}
    />
  );
}

function Matchup({ item, compact = false }: CaseProps & { readonly compact?: boolean }) {
  const { t } = useI18n();
  const team = (name: string) => (
    <span
      {...applyStyles(
        compact ? typography.body : typography.title,
        styles.team,
        !compact && styles.heroTeam,
      )}
    >
      <span {...applyStyles(compact ? styles.smallCrest : styles.crest)}>
        <TeamShield name={name} />
      </span>
      {name}
    </span>
  );
  return (
    <span {...applyStyles(compact ? styles.opponents : styles.matchup)}>
      {team(teamName(item.home.name, t))}
      {compact ? <span {...applyStyles(typography.caption, styles.versus)}>vs</span> : null}
      {team(teamName(item.away.name, t))}
    </span>
  );
}

function Timeline({ item, when }: CaseProps & { readonly when: Intl.DateTimeFormat }) {
  const { t } = useI18n();
  const { dispute } = item;
  const opener = [item.home, item.away].find((side) => side.teamId === dispute?.openedByTeamId);
  // Integrity reviews can enter the queue without a team ever opening a dispute.
  const events = [
    {
      icon: CalendarBlankIcon,
      label: t("disputes.list.scheduled"),
      at: item.scheduledStartAt,
      note: null,
    },
    dispute && {
      icon: ScalesIcon,
      label: t("disputes.list.opened"),
      at: dispute.openedAt,
      note: t("encounter.selection.dispute.openedBy", { team: teamName(opener?.name ?? null, t) }),
    },
    item.status === "organizer_review" && {
      icon: ClockIcon,
      label: t("disputes.list.inReview"),
      at: dispute?.reviewStartedAt ?? item.since,
      note: dispute ? null : t("disputes.list.noDispute"),
    },
  ].filter((event) => !!event);

  return (
    <ol {...applyStyles(styles.list, styles.events)}>
      {events.map(({ icon: Icon, label, at, note }, index) => (
        <li key={label} {...applyStyles(styles.event)}>
          <span {...applyStyles(styles.icon, index === events.length - 1 && styles.currentIcon)}>
            <Icon aria-hidden size={14} />
          </span>
          <div {...applyStyles(typography.body, styles.eventName)}>
            {label}
            {note ? <Caption as="p">{note}</Caption> : null}
          </div>
          <time dateTime={at} {...applyStyles(typography.caption, styles.date)}>
            {when.format(new Date(at))}
          </time>
        </li>
      ))}
    </ol>
  );
}

export function DisputeFocus({
  competitionId,
  organizationId,
  cases,
  focus,
  newest,
  timeZone,
  onSelect,
  onSort,
}: {
  readonly competitionId: string;
  readonly organizationId: string;
  readonly cases: readonly CompetitionDisputeDto[];
  readonly focus: string | undefined;
  readonly newest: boolean;
  readonly timeZone: string;
  readonly onSelect: (encounterId: string) => void;
  readonly onSort: () => void;
}) {
  const { locale, t } = useI18n();
  const panel = useRef<HTMLElement>(null);
  const id = useId();
  // The API returns the oldest change first. A case may leave the queue while we're away.
  const items = newest ? [...cases].reverse() : cases;
  const index = Math.max(
    0,
    items.findIndex((item) => item.encounterId === focus),
  );
  const current = items[index];
  if (!current) return null;
  const day = getDateTimeFormat(locale, { timeZone, day: "numeric", month: "short" });
  const when = getDateTimeFormat(locale, {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const move = (delta: number) => {
    const next = items[(index + delta + items.length) % items.length];
    if (next) onSelect(next.encounterId);
  };
  const openLabel = t("disputes.list.open", {
    home: teamName(current.home.name, t),
    away: teamName(current.away.name, t),
  });
  return (
    <>
      <section ref={panel} aria-label={t("disputes.list.label")} {...applyStyles(styles.focus)}>
        <div {...applyStyles(styles.pitch)}>
          <img alt="" data-outline="none" src={stadium} {...applyStyles(styles.photo)} />
          <div id={id} aria-live="polite" aria-atomic="true" {...applyStyles(styles.summary)}>
            <CaseStatus item={current} />
            <Matchup item={current} />
            <span {...applyStyles(vis.srOnly)}>
              {t("disputes.list.waiting", { since: when.format(new Date(current.since)) })}
            </span>
          </div>
          <Button
            dense
            role="link"
            aria-label={openLabel}
            aria-describedby={id}
            render={
              <Link
                hash={DISPUTE_REVIEW_ANCHOR}
                params={{ orgId: organizationId, competitionId, encounterId: current.encounterId }}
                to="/orgs/$orgId/competitions/$competitionId/encounters/$encounterId"
              />
            }
          >
            {t("disputes.list.review")} <ArrowUpRightIcon aria-hidden size={16} />
          </Button>
        </div>
        <div {...applyStyles(styles.story)}>
          <div {...applyStyles(styles.header)}>
            <h2 {...applyStyles(typography.body, styles.title)}>{t("disputes.list.timeline")}</h2>
            <div {...applyStyles(styles.line)}>
              {items.length > 1 ? (
                <Button
                  type="button"
                  dense
                  size="icon"
                  variant="ghost"
                  aria-label={t("disputes.list.previous")}
                  onClick={() => move(-1)}
                >
                  <CaretLeftIcon aria-hidden size={16} />
                </Button>
              ) : null}
              <Caption className={styles.number}>
                {index + 1} / {items.length}
              </Caption>
              {items.length > 1 ? (
                <Button
                  type="button"
                  dense
                  size="icon"
                  variant="ghost"
                  aria-label={t("disputes.list.next")}
                  onClick={() => move(1)}
                >
                  <CaretRightIcon aria-hidden size={16} />
                </Button>
              ) : null}
            </div>
          </div>
          <Timeline item={current} when={when} />
        </div>
      </section>
      <section aria-labelledby={id + "-cases"}>
        <div {...applyStyles(styles.queueHeader)}>
          <h2 id={id + "-cases"} {...applyStyles(typography.body, styles.title, styles.queueTitle)}>
            {t("disputes.list.cases")}
          </h2>
          {items.length > 1 ? (
            <Button
              type="button"
              dense
              variant="ghost"
              onClick={onSort}
              className={[typography.caption, styles.sort]}
            >
              <ArrowsDownUpIcon size={15} aria-hidden />
              {t(newest ? "disputes.list.newest" : "disputes.list.oldest")}
            </Button>
          ) : null}
        </div>
        <ol {...applyStyles(styles.list)}>
          {items.map((item) => {
            const selected = item.encounterId === current.encounterId;
            const Icon = selected ? EyeIcon : CaretRightIcon;
            return (
              <li key={item.encounterId}>
                <button
                  type="button"
                  aria-pressed={selected}
                  {...applyStyles(styles.row, dataRows.compact, selected && styles.selected)}
                  onClick={() => {
                    onSelect(item.encounterId);
                    panel.current?.scrollIntoView?.({ block: "nearest" });
                  }}
                >
                  <Matchup item={item} compact />
                  <CaseStatus item={item} compact />
                  <time
                    dateTime={item.since}
                    title={when.format(new Date(item.since))}
                    {...applyStyles(typography.caption, styles.date)}
                  >
                    {t("disputes.list.since", { since: day.format(new Date(item.since)) })}
                  </time>
                  <Icon
                    size={16}
                    aria-hidden
                    {...applyStyles(styles.pointer, selected && styles.active)}
                  />
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
