import { useId, useState, type ReactNode } from "react";
import type { EncounterViewDto } from "@futrob/api-contracts";
import type { EncounterPreview } from "@futrob/sdk";
import { applyStyles, Caption, Card, Heading, Text, typography, type Icon } from "@futrob/ui";
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretRightIcon,
  CheckIcon,
  ClipboardTextIcon,
  ClockIcon,
  LockSimpleIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  ScheduleChangesSection,
  type ScheduleChangesState,
} from "@/modules/scheduling/presentation/schedule-changes-section.tsx";
import { scheduleChangeSummary } from "@/modules/scheduling/presentation/schedule-change-summary.ts";
import type { Formats } from "./encounter-parts.tsx";
import { styles } from "./encounter-reader.styles.ts";

type ReaderProps = {
  readonly approved: boolean;
  readonly view: EncounterViewDto;
  readonly preview: EncounterPreview | null;
  readonly formats: Formats;
  readonly schedule?: ScheduleChangesState;
  readonly pending: number;
};

export function EncounterReader({
  approved,
  view,
  preview,
  formats,
  schedule,
  pending,
}: ReaderProps) {
  const { t } = useI18n();
  const series = preview?.series;
  const outcome = series?.kind === "single" || series?.kind === "aggregate" ? series.outcome : null;
  const review = view.administrativeDecision
    ? t(`encounter.administrative.kind.${view.administrativeDecision.kind}`)
    : outcome === "draw"
      ? t("encounter.outcome.draw")
      : outcome
        ? t("encounter.outcome.win", { team: view[outcome].name })
        : t("encounter.detail.recorded");
  return (
    <div {...applyStyles(styles.columns)}>
      <Card className={styles.timeline}>
        <Heading as="h2" className={typography.title}>
          {t("encounter.detail.status")}
        </Heading>
        <ol {...applyStyles(styles.steps)}>
          <Step
            icon={ClockIcon}
            done={approved}
            current={!approved}
            title={t(approved ? "encounter.detail.time" : "encounter.detail.scheduled")}
          >
            <time dateTime={view.scheduledStartAt} {...applyStyles(styles.time)}>
              {formats.longKickoff.format(new Date(view.scheduledStartAt))}
            </time>
          </Step>
          <Step
            icon={ClipboardTextIcon}
            done={approved}
            title={t(
              approved && series?.kind === "single"
                ? "encounter.hero.seriesSingle"
                : "encounter.detail.review",
            )}
          >
            {approved ? review : t("encounter.detail.reviewHelp")}
            {approved &&
              view.officialMatches.length === 1 &&
              view.officialSlotSources[0] === "administrative" &&
              " · " + t("encounter.administrative.metricsExcluded")}
          </Step>
          <Step
            icon={TrophyIcon}
            done={approved}
            last
            title={t(approved ? "encounter.detail.approved" : "encounters.list.status.official")}
          >
            {t(approved ? "encounter.detail.approvedHelp" : "encounter.detail.officialHelp")}
          </Step>
        </ol>
      </Card>
      <section {...applyStyles(styles.details)}>
        <Heading as="h2" className={[typography.title, styles.heading]}>
          {t("encounter.detail.details")}
        </Heading>
        {view.officialMatches.length > 1 && (
          <Detail icon={ClockIcon} title={t("encounter.slots.title")} expanded>
            {view.officialMatches.map((match) => {
              const slot = preview?.slots.find((entry) => entry.slot === match.officialSlot);
              return (
                <div key={match.officialSlot} {...applyStyles(styles.slot)}>
                  <Text weight="medium">
                    {t("encounter.slot.label", { slot: match.officialSlot })}
                  </Text>
                  <time dateTime={match.scheduledStartAt}>
                    {formats.kickoff.format(new Date(match.scheduledStartAt))}
                  </time>
                  {approved &&
                    view.officialSlotSources[match.officialSlot - 1] === "administrative" && (
                      <Caption>
                        {t("encounter.administrative.slot.source.administrative")} ·{" "}
                        {t("encounter.administrative.metricsExcluded")}
                      </Caption>
                    )}
                  {slot?.kind === "scored" && (
                    <strong>
                      {slot.score.home}–{slot.score.away}
                    </strong>
                  )}
                </div>
              );
            })}
          </Detail>
        )}
        {schedule && (
          <ScheduleDetail
            schedule={schedule}
            view={view}
            formats={formats}
            approved={approved}
            pending={pending}
          />
        )}
        <Detail
          icon={LockSimpleIcon}
          title={t("encounter.detail.ea")}
          description={t("encounter.detail.restricted")}
        >
          <Text>{t("encounter.candidates.forbidden.description")}</Text>
        </Detail>
      </section>
    </div>
  );
}

function Step({
  icon,
  done,
  current = false,
  last = false,
  title,
  children,
}: {
  readonly icon: Icon;
  readonly done: boolean;
  readonly current?: boolean;
  readonly last?: boolean;
  readonly title: string;
  readonly children: ReactNode;
}) {
  const Mark = done ? CheckIcon : icon;
  return (
    <li
      aria-current={current ? "step" : undefined}
      {...applyStyles(styles.step, !last && styles.continues)}
    >
      <span
        aria-hidden="true"
        {...applyStyles(styles.marker, current && styles.activeMarker, done && styles.done)}
      >
        <Mark size={16} />
      </span>
      <div {...applyStyles(styles.copy)}>
        <Text tone="default" weight="semibold" className={current ? styles.active : undefined}>
          {title}
        </Text>
        <Text tone="muted" className={styles.support}>
          {children}
        </Text>
      </div>
    </li>
  );
}

function Detail({
  icon: Icon,
  title,
  description,
  expanded = false,
  warning = false,
  children,
}: {
  readonly icon: Icon;
  readonly title: string;
  readonly description?: string;
  readonly expanded?: boolean;
  readonly warning?: boolean;
  readonly children: ReactNode;
}) {
  const id = useId();
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? expanded;
  const Arrow = open ? CaretDownIcon : CaretRightIcon;
  return (
    <div {...applyStyles(styles.detail)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOverride(!open)}
        {...applyStyles(styles.trigger)}
      >
        <Icon aria-hidden="true" size={18} />
        <span {...applyStyles(styles.copy)}>
          <Text tone="default" weight="semibold" className={open ? styles.active : undefined}>
            {title}
          </Text>
          {description && (
            <Caption as="span" className={warning ? styles.warning : undefined}>
              {description}
            </Caption>
          )}
        </span>
        <Arrow aria-hidden="true" size={15} />
      </button>
      <div hidden={!open} id={id}>
        {open && <div {...applyStyles(styles.content)}>{children}</div>}
      </div>
    </div>
  );
}

function ScheduleDetail({
  schedule,
  view,
  formats,
  approved,
  pending,
}: Omit<ReaderProps, "preview" | "schedule"> & { readonly schedule: ScheduleChangesState }) {
  const { t } = useI18n();
  const description = () => {
    switch (schedule.kind) {
      case "loading":
        return t("reschedule.loading");
      case "forbidden":
        return t("encounter.detail.restricted");
      case "error":
        return t("reschedule.error");
      case "ready":
        if (schedule.refreshFailed) return t("reschedule.refreshFailed");
        if (pending) return t("encounter.detail.changes", { count: pending });
        if (schedule.requests.length) return t("encounter.detail.history");
        return t(approved ? "encounter.detail.closed" : "encounter.detail.empty");
    }
  };
  const readOnly =
    schedule.kind === "ready" &&
    schedule.creation.blockedReason === "permission" &&
    !schedule.refreshFailed &&
    schedule.requests.every((request) => request.allowedActions.length === 0);
  const history = <ScheduleChangesSection state={schedule} view={view} />;
  return (
    <Detail
      icon={schedule.kind === "forbidden" ? LockSimpleIcon : CalendarBlankIcon}
      title={t("encounter.tabs.schedule")}
      description={description()}
      expanded={pending > 0 || schedule.kind === "error"}
      warning={pending > 0}
    >
      {readOnly && pending > 0 ? (
        <>
          {schedule.requests.map((request) => {
            const change = scheduleChangeSummary(request, view);
            if (change.kind !== "pending") return null;
            const proposal = request.proposals.find(
              (item) => item.id === request.currentProposalId,
            );
            const team = [view.home, view.away].find(
              (side) => side.teamId === proposal?.proposedByTeamId,
            );
            return (
              <div key={request.id} {...applyStyles(styles.copy)}>
                {request.scope.type === "official_match" && (
                  <Text>{t("encounter.slot.label", { slot: request.scope.officialSlot })}</Text>
                )}
                <div {...applyStyles(styles.times)}>
                  <div {...applyStyles(styles.copy)}>
                    <Caption>{t("reschedule.currentStart")}</Caption>
                    <time dateTime={change.from}>
                      {formats.kickoff.format(new Date(change.from))}
                    </time>
                  </div>
                  <ArrowRightIcon aria-hidden="true" size={16} />
                  <div {...applyStyles(styles.copy)}>
                    <Caption>{t("encounter.detail.proposal")}</Caption>
                    <time {...applyStyles(styles.warning)} dateTime={change.to}>
                      {formats.kickoff.format(new Date(change.to))}
                    </time>
                  </div>
                </div>
                {team && <Text>{t("reschedule.proposedBy", { team: team.name })}</Text>}
                {request.status === "escalated" && <Text>{t("reschedule.status.escalated")}</Text>}
              </div>
            );
          })}
          <Text>{t("encounter.detail.unchanged")}</Text>
          <details>
            <summary {...applyStyles(styles.history)}>{t("reschedule.history")}</summary>
            {history}
          </details>
        </>
      ) : readOnly && !schedule.requests.length ? (
        <Text>{t(approved ? "reschedule.blocked.result_protected" : "reschedule.emptyHelp")}</Text>
      ) : (
        history
      )}
    </Detail>
  );
}
