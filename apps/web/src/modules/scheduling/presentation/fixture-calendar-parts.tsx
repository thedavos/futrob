import { MatchMarker } from "@/shared/presentation/match-score.tsx";
import { Link } from "@tanstack/react-router";
import { fixtureReturnSearch } from "./fixture-calendar-search.ts";
import { CaretRightIcon } from "@phosphor-icons/react";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { applyStyles, Badge, Caption, Text, Heading } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  fixtureRoundLabel,
  fixtureSideLabel,
  fixtureStageLabel,
} from "./competition-fixture-labels.ts";
import type { FixtureSide } from "./competition-fixture-view.ts";
import { formatDateKey } from "@/shared/presentation/date-picker/calendar-dates.ts";
import {
  type FixtureCalendarEntry,
  type FixtureDayUniformContext,
  fixtureDayUniformContext,
  type FixtureCalendarDay,
} from "./fixture-calendar-model.ts";
import { styles } from "./fixture-calendar.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { EditableEncounter } from "./fixture-encounter-edit.tsx";

export type FixtureCalendarScope = {
  readonly organizationId: string;
  readonly competitionId: string;
};

/** Formatting shared by every view: one locale and the competition's time zone. */
export type FixtureCalendarFormat = {
  readonly locale: string;
  readonly t: Translator;
  readonly time: (iso: string) => string;
  readonly longDate: (date: string) => string;
  readonly shortDate: (date: string) => string;
  readonly compactDate: (date: string) => string;
  /** Stage names only help when the fixture has more than one stage. */
  readonly commonSlots: number | null;
  readonly showStage: boolean;
};

export function fixtureCalendarFormat(
  locale: string,
  timeZone: string,
  t: Translator,
  stageCount: number,
  commonSlots: number | null,
): FixtureCalendarFormat {
  const time = getDateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  });
  return {
    commonSlots,
    locale,
    t,
    time: (iso) => time.format(new Date(iso)),
    longDate: (date) =>
      formatDateKey(date, locale, { weekday: "long", day: "numeric", month: "long" }),
    shortDate: (date) =>
      formatDateKey(date, locale, { weekday: "short", day: "numeric", month: "short" }),
    compactDate: (date) => formatDateKey(date, locale, { day: "numeric", month: "short" }),
    showStage: stageCount > 1,
  };
}

/**
 * Row metadata trimmed to what is NOT already stated by the day heading (`uniform`).
 */
function fixtureEntryMeta(
  entry: FixtureCalendarEntry,
  format: FixtureCalendarFormat,
  uniform: FixtureDayUniformContext,
): string {
  const { t } = format;
  const includeStage = format.showStage && uniform.stageKind === null;
  const includeRound = uniform.roundName === null;
  const includeSlots = uniform.officialMatchCount === null;
  return [
    includeStage ? fixtureStageLabel(entry.stageKind, t) : null,
    includeRound ? fixtureRoundLabel(entry.roundName, t) : null,
    entry.encounter.group ? t("fixture.group", { group: entry.encounter.group }) : null,
    includeSlots ? t("fixture.slots", { count: entry.encounter.officialMatchCount }) : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
}

function isOpenSide(side: FixtureSide): boolean {
  return side.kind !== "team" || side.name === null;
}

type LinkProps = FixtureCalendarScope & {
  readonly entry: FixtureCalendarEntry;
  readonly format: FixtureCalendarFormat;
};

function encounterLinkProps({ competitionId, entry, format, organizationId }: LinkProps) {
  const { t } = format;
  const home = fixtureSideLabel(entry.encounter.home, t);
  const away = fixtureSideLabel(entry.encounter.away, t);
  const time = format.time(entry.encounter.scheduledStartAt);
  return {
    home,
    away,
    time,
    homeOpen: isOpenSide(entry.encounter.home),
    awayOpen: isOpenSide(entry.encounter.away),
    label: t("fixture.openAt", {
      home,
      away,
      date: `${format.longDate(entry.date)}, ${time}`,
    }),
    params: { orgId: organizationId, competitionId, encounterId: entry.encounter.id },
  };
}

export function FixtureDay({
  day,
  format,
  compact = false,
  inRound = false,
  isNext = false,
  ...scope
}: FixtureCalendarScope & {
  readonly day: FixtureCalendarDay;
  readonly format: FixtureCalendarFormat;
  readonly compact?: boolean;
  readonly inRound?: boolean;
  readonly isNext?: boolean;
}) {
  const uniform = fixtureDayUniformContext(day.entries);
  const headingId = `fixture-day-${day.date}`;
  const { t } = format;
  const context = [
    !inRound && format.showStage && uniform.stageKind
      ? fixtureStageLabel(uniform.stageKind, t)
      : null,
    !inRound && uniform.roundName ? fixtureRoundLabel(uniform.roundName, t) : null,
    uniform.officialMatchCount && !format.commonSlots
      ? t("fixture.perEncounter", { count: uniform.officialMatchCount })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section aria-labelledby={headingId} {...applyStyles(styles.daySection)}>
      <div {...applyStyles(styles.dayHeading)}>
        <div {...applyStyles(styles.dayHeadingMain)}>
          <Heading as={inRound ? "h3" : "h2"} className={styles.dateTitle} id={headingId}>
            {format.longDate(day.date)}
          </Heading>
          <Badge appearance="inline" variant="primary">
            {day.entries.length}
          </Badge>
        </div>
        {context ? <Caption as="span">{context}</Caption> : null}
        {isNext ? <Badge variant="primary">{t("fixture.agenda.nextDate")}</Badge> : null}
      </div>
      <ol {...applyStyles(styles.rows)}>
        {day.entries.map((entry) => (
          <li key={entry.encounter.id} {...applyStyles(styles.rowItem)}>
            <FixtureEncounterRow
              compact={compact}
              entry={entry}
              format={format}
              uniform={uniform}
              {...scope}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

function FixtureEncounterRow({
  compact,
  uniform,
  ...props
}: LinkProps & {
  readonly compact: boolean;
  readonly uniform: FixtureDayUniformContext;
}) {
  const { away, awayOpen, home, homeOpen, label, params, time } = encounterLinkProps(props);
  const { entry, format, competitionId, organizationId } = props;
  const meta = fixtureEntryMeta(entry, format, uniform);
  const side = (name: string, open: boolean, local: boolean) => (
    <span {...applyStyles(styles.side, local && !compact && styles.sideHome)}>
      {!open ? <WorkspaceClubCrest className={styles.crest} name={name} imageUrl={null} /> : null}
      <Text tone={open ? "muted" : "default"} weight={open ? "medium" : "semibold"}>
        {name}
      </Text>
    </span>
  );
  return (
    <EditableEncounter
      encounter={entry.encounter}
      competitionId={competitionId}
      organizationId={organizationId}
    >
      <Link
        aria-label={label}
        params={params}
        from="/orgs/$orgId/competitions/$competitionId/fixture"
        search={fixtureReturnSearch}
        to="/orgs/$orgId/competitions/$competitionId/encounters/$encounterId"
        {...applyStyles(styles.row, !compact && styles.centeredRow)}
      >
        <span {...applyStyles(!compact && styles.stackedTime)}>
          <MatchMarker size="fixture">
            <time dateTime={entry.encounter.scheduledStartAt}>{time}</time>
          </MatchMarker>
        </span>
        <span {...applyStyles(styles.rowMain)}>
          <span {...applyStyles(styles.matchup, compact && styles.matchupCompact)}>
            {side(home, homeOpen, true)}
            {!compact ? (
              <span {...applyStyles(styles.centerTime)}>
                <MatchMarker size="fixture">
                  <time dateTime={entry.encounter.scheduledStartAt}>{time}</time>
                </MatchMarker>
              </span>
            ) : null}
            {side(away, awayOpen, false)}
          </span>
          {meta ? (
            <Caption as="span" className={styles.entryMeta}>
              {meta}
            </Caption>
          ) : null}
        </span>
        <CaretRightIcon aria-hidden="true" {...applyStyles(styles.chevron)} />
      </Link>
    </EditableEncounter>
  );
}
