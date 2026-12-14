import { useHydrated } from "@tanstack/react-router";
import type { PublicCalendarEntryDto, PublicEncounterStatusDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { ArrowUpIcon, CalendarBlankIcon, ClockIcon, SealCheckIcon } from "@phosphor-icons/react";
import { applyStyles, Badge, Caption, Score, typography, vis, type Icon } from "@futrob/ui";
import { PortalMatchScore, PortalMatchTeam, PortalRoundTime } from "./public-portal-matchup.tsx";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getBrowserTimeZone, timeZoneCity } from "@/shared/presentation/time-zone-options.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { kickoffLabel, kickoffTimeOnly, type PortalRef } from "./public-portal-model.ts";
import { matchupStyles } from "./public-portal-matchup.styles.ts";
import { heroStyles } from "./public-portal-cover-hero.styles.ts";
import { sharedStyles } from "./public-portal-shared.styles.ts";

/** Share the same dated update on the Worker and in the browser, even across midnight. */
export function portalUpdateLabel(iso: string | null, timeZone: string, locale: string) {
  if (!iso) return null;
  const date = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone });
  return `${date.format(new Date(iso))} · ${timeZone}`;
}

// Keep the Worker and the first client render on the competition's clock.
export function useKickoffZone(timeZone: string, scheduled: boolean) {
  const hydrated = useHydrated();
  if (!hydrated || !scheduled) return timeZone;
  const viewerZone = getBrowserTimeZone();
  if (viewerZone === timeZone) return timeZone;
  // Browsers can shorten IANA names, e.g. America/Argentina/Buenos_Aires.
  const resolvedZone = getDateTimeFormat(undefined, { timeZone }).resolvedOptions().timeZone;
  return viewerZone === resolvedZone ? timeZone : viewerZone;
}

function kickoffDay(iso: string, timeZone: string, locale: string) {
  return getDateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(new Date(iso));
}

interface KickoffProps {
  readonly iso: string;
  readonly timeZone: string;
}

function PortalKickoffClock({
  iso,
  timeZone,
  label,
}: KickoffProps & {
  readonly label: string;
}) {
  const { locale } = useI18n();

  return (
    <time dateTime={iso} title={timeZone} {...applyStyles(sharedStyles.clockColumn)}>
      <Caption as="span" className={sharedStyles.columnLabel}>
        {label}
      </Caption>
      <Score as="span" align="center" className={sharedStyles.columnHour}>
        {kickoffTimeOnly(iso, timeZone, locale)}
      </Score>
      <Caption as="span">{kickoffDay(iso, timeZone, locale)}</Caption>
    </time>
  );
}

export function PortalKickoffComparison({
  compact = false,
  iso,
  timeZone,
}: KickoffProps & {
  readonly compact?: boolean;
}) {
  const { t } = useI18n();
  const viewerZone = useKickoffZone(timeZone, true);
  return (
    <div {...applyStyles(sharedStyles.clocks, compact && sharedStyles.compactClocks)}>
      <PortalKickoffClock
        iso={iso}
        timeZone={timeZone}
        label={t("portal.cover.tournamentTime", { city: timeZoneCity(timeZone) })}
      />
      {viewerZone !== timeZone ? (
        <PortalKickoffClock
          iso={iso}
          timeZone={viewerZone}
          label={t("portal.cover.viewerTime", { city: timeZoneCity(viewerZone) })}
        />
      ) : null}
    </div>
  );
}

export function PortalKickoff({
  iso,
  timeZone,
  compactZone = false,
}: KickoffProps & { readonly compactZone?: boolean }) {
  const { locale } = useI18n();
  return (
    <Caption as="span" className={sharedStyles.kickoff}>
      <time dateTime={iso}>
        {kickoffLabel(iso, timeZone, locale)} ·{" "}
        {compactZone ? (
          <>
            <span {...applyStyles(heroStyles.wideOnly)}>{timeZone}</span>
            <span title={timeZone} {...applyStyles(heroStyles.narrowOnly)}>
              {timeZoneCity(timeZone)}
            </span>
          </>
        ) : (
          timeZone
        )}
      </time>
    </Caption>
  );
}

export function PortalRowClocks({
  cover = false,
  iso,
  timeZone,
  viewerZone,
  agenda = false,
}: KickoffProps & {
  readonly cover?: boolean;
  readonly viewerZone: string;
  readonly agenda?: boolean;
}) {
  const { locale, t } = useI18n();
  function clock(zone: string) {
    const local = zone !== timeZone;
    const city = timeZoneCity(zone);
    return (
      <time
        dateTime={iso}
        title={zone}
        {...applyStyles(
          sharedStyles.rowClock,
          agenda && matchupStyles.agendaClock,
          agenda && local && matchupStyles.agendaViewerClock,
        )}
      >
        <span {...applyStyles(sharedStyles.rowHour)}>{kickoffTimeOnly(iso, zone, locale)}</span>
        <span>
          {local ? t("portal.cover.localTime") : city}
          {local ? <span {...applyStyles(vis.srOnly)}> · {city}</span> : null}
          {local || !agenda ? ` · ${kickoffDay(iso, zone, locale)}` : null}
        </span>
      </time>
    );
  }
  return (
    <Caption
      className={[
        sharedStyles.rowClocks,
        cover && matchupStyles.roundClocks,
        agenda && matchupStyles.agendaClocks,
      ]}
    >
      {clock(timeZone)}
      {viewerZone !== timeZone ? clock(viewerZone) : null}
    </Caption>
  );
}

const FORM_SLOTS = 5;

type FormOutcome = "win" | "draw" | "loss";

const FORM_STYLE = {
  win: sharedStyles.formWin,
  draw: sharedStyles.formDraw,
  loss: sharedStyles.formLoss,
} as const satisfies Record<FormOutcome, (typeof sharedStyles)[keyof typeof sharedStyles]>;

export function PortalFormStrip({
  compact = false,
  form,
  narrow = false,
  t,
}: {
  readonly compact?: boolean;
  readonly form: readonly FormOutcome[];
  readonly narrow?: boolean;
  readonly t: Translator;
}) {
  if (!form.length) {
    return (
      <>
        <span {...applyStyles(narrow && sharedStyles.formNarrow, vis.srOnly)}>
          {t("portal.standings.formUnavailable")}
        </span>
        {!narrow ? (
          <span aria-hidden="true" {...applyStyles(sharedStyles.formEmpty)}>
            —
          </span>
        ) : null}
      </>
    );
  }

  const visible = form.slice(-FORM_SLOTS);
  const slot = applyStyles(sharedStyles.formSlot, compact && sharedStyles.formCompact);
  return (
    <span {...applyStyles(sharedStyles.form, narrow && sharedStyles.formNarrow)}>
      <span {...applyStyles(vis.srOnly)}>
        {t("standings.col.form.full")}:{" "}
        {visible.map((result) => t(`standings.form.${result}`)).join(", ")}
      </span>
      {Array.from({ length: FORM_SLOTS - visible.length }, (_, index) => (
        <span key={`gap-${index}`} aria-hidden="true" {...slot}>
          <span {...applyStyles(sharedStyles.formDot)} />
        </span>
      ))}
      {visible.map((result, index) => (
        <span
          key={index}
          aria-hidden="true"
          {...applyStyles(
            sharedStyles.formSlot,
            compact && sharedStyles.formCompact,
            sharedStyles.formResult,
            FORM_STYLE[result],
            index === visible.length - 1 && sharedStyles.formLatest,
          )}
        >
          {t(`standings.form.${result}.short`)}
        </span>
      ))}
    </span>
  );
}

const ENCOUNTER_STATUS_META = {
  official: {
    label: "portal.encounter.status.official",
    variant: "approved",
    icon: SealCheckIcon,
  },
  awaiting_result: {
    label: "portal.encounter.status.awaiting_result",
    variant: "warning",
    icon: ClockIcon,
  },
  scheduled: {
    label: "portal.encounter.status.scheduled",
    variant: "outline",
    icon: CalendarBlankIcon,
  },
} as const satisfies Record<
  PublicEncounterStatusDto,
  {
    readonly label: ParameterlessMessageKey;
    readonly variant: "approved" | "warning" | "outline";
    readonly icon: Icon;
  }
>;

export function PortalEncounterRow({
  anchor,
  cover = false,
  calendarRef,
  entry,
  selectedTeam,
  agenda = false,
  timeZone,
  viewerZone = timeZone,
}: {
  readonly viewerZone?: string;
  readonly anchor?: string;
  readonly cover?: boolean;
  readonly calendarRef?: PortalRef;
  readonly entry: PublicCalendarEntryDto;
  readonly selectedTeam?: string | null;
  readonly agenda?: boolean;
  readonly timeZone: string;
}) {
  const { locale, t } = useI18n();
  const format = agenda ? kickoffTimeOnly : kickoffLabel;
  const score = entry.status === "official" ? entry.score : null;
  const withRound = cover || agenda;
  const coverFixture = cover && entry.status === "scheduled";
  const meta = ENCOUNTER_STATUS_META[entry.status];
  const StatusIcon = meta.icon;
  const teamProps = { layout: "row", portalRef: calendarRef, selectedTeam } as const;

  const kickoff =
    entry.status === "scheduled" ? (
      <PortalRowClocks
        cover={cover}
        iso={entry.scheduledStartAt}
        timeZone={timeZone}
        agenda={agenda}
        viewerZone={viewerZone}
      />
    ) : (
      <Caption className={sharedStyles.kickoff}>
        <time dateTime={entry.scheduledStartAt}>
          {format(entry.scheduledStartAt, timeZone, locale)}
        </time>
      </Caption>
    );

  return (
    <li {...applyStyles(sharedStyles.listItem)}>
      <article
        id={anchor}
        tabIndex={anchor ? -1 : undefined}
        aria-label={t("portal.encounter.label", {
          home: entry.homeTeamName,
          away: entry.awayTeamName,
        })}
        {...applyStyles(
          sharedStyles.row,
          cover && sharedStyles.rowCompact,
          agenda && matchupStyles.agendaRow,
          !!anchor && sharedStyles.jumpTarget,
          !!anchor && stylex.defaultMarker(),
        )}
      >
        <div {...applyStyles(sharedStyles.meta, agenda && matchupStyles.agendaMeta)}>
          {withRound ? (
            <PortalRoundTime round={entry.roundNumber} agenda={agenda}>
              {kickoff}
            </PortalRoundTime>
          ) : (
            kickoff
          )}
          <div {...applyStyles(sharedStyles.statusCell)}>
            <Badge variant={meta.variant} className={coverFixture && matchupStyles.scheduledBadge}>
              <StatusIcon
                aria-hidden="true"
                {...applyStyles(
                  sharedStyles.statusIcon,
                  coverFixture && matchupStyles.scheduledIcon,
                )}
              />
              {t(meta.label)}
            </Badge>
            {entry.status === "official" && entry.resultOrigin ? (
              // The organization decided this result; the public never sees its reason (#356).
              <Badge variant="outline">{t(`portal.encounter.origin.${entry.resultOrigin}`)}</Badge>
            ) : null}
          </div>
        </div>
        <div {...applyStyles(sharedStyles.matchup)}>
          <PortalMatchTeam {...teamProps} home name={entry.homeTeamName} />
          <PortalMatchTeam {...teamProps} name={entry.awayTeamName} />
          <PortalMatchScore score={score} row />
        </div>
        {anchor ? (
          <a
            href={`#summary-${anchor}`}
            {...applyStyles(typography.label, sharedStyles.backToSummary)}
          >
            <ArrowUpIcon aria-hidden="true" size={16} />
            {t("portal.calendar.back")}
          </a>
        ) : null}
      </article>
    </li>
  );
}

export function PortalEncounterList({
  anchors,
  cover = false,
  calendarRef,
  entries,
  selectedTeam,
  agenda = false,
  timeZone,
}: {
  readonly anchors?: ReadonlyMap<PublicCalendarEntryDto, string>;
  readonly cover?: boolean;
  readonly calendarRef?: PortalRef;
  readonly entries: readonly PublicCalendarEntryDto[];
  readonly selectedTeam?: string | null;
  readonly agenda?: boolean;
  readonly timeZone: string;
}) {
  const viewerZone = useKickoffZone(
    timeZone,
    entries.some((entry) => entry.status === "scheduled"),
  );
  return (
    <ul {...applyStyles(cover ? sharedStyles.listBare : sharedStyles.list)}>
      {entries.map((entry) => (
        <PortalEncounterRow
          anchor={anchors?.get(entry)}
          calendarRef={calendarRef}
          cover={cover}
          entry={entry}
          selectedTeam={selectedTeam}
          key={`${entry.roundNumber}:${entry.scheduledStartAt}:${entry.homeTeamName}:${entry.awayTeamName}`}
          agenda={agenda}
          viewerZone={viewerZone}
          timeZone={timeZone}
        />
      ))}
    </ul>
  );
}

/**
 * Points a sanction took away, next to the net total that already excludes them. Screen readers
 * hear the full sentence instead of the «−3 pts» shorthand.
 */
export function PortalPointsDeducted({ points }: { readonly points: number | undefined }) {
  const { t } = useI18n();
  if (points === undefined || points <= 0) return null;
  return (
    <span {...applyStyles(typography.caption, sharedStyles.deduction)}>
      <span aria-hidden="true">{t("portal.standings.deducted", { count: points })}</span>
      <span {...applyStyles(vis.srOnly)}>
        {t("portal.standings.deducted.label", { count: points })}
      </span>
    </span>
  );
}
