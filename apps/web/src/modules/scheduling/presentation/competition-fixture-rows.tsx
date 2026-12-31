import stadium from "@/assets/kickoff-stadium.svg";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { Link } from "@tanstack/react-router";
import { fixtureReturnSearch } from "./fixture-calendar-search.ts";
import {
  CalendarBlankIcon,
  CaretRightIcon,
  CoffeeIcon,
  ProhibitIcon,
  UserMinusIcon,
} from "@phosphor-icons/react";
import { applyStyles, Badge, Caption, Score, Text } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  fixtureByeLabel,
  fixtureSideAccessibleName,
  fixtureSideLabel,
} from "./competition-fixture-labels.ts";
import { styles } from "./competition-fixture-page.styles.ts";
import type {
  FixtureEncounterView,
  FixtureRoundView,
  FixtureSide,
} from "./competition-fixture-view.ts";
import { EditableEncounter } from "./fixture-encounter-edit.tsx";

type Scope = { readonly organizationId: string; readonly competitionId: string };

/** Waiting for the previous round, not missing data: says when and what it waits for. */
export function UnpairedRound({
  kickoff,
  round,
  t,
}: {
  readonly kickoff: Intl.DateTimeFormat;
  readonly round: FixtureRoundView;
  readonly t: Translator;
}) {
  return (
    <div {...applyStyles(styles.stateRow)}>
      <CalendarBlankIcon aria-hidden size={20} {...applyStyles(styles.stateIcon)} />
      <div {...applyStyles(styles.stateCopy)}>
        <Text weight="medium">{t("fixture.round.pending", { number: round.number - 1 })}</Text>
        <Caption as="p">
          <time dateTime={round.scheduledStartAt}>
            {t("fixture.round.expected", {
              date: kickoff.format(new Date(round.scheduledStartAt)),
            })}
          </time>
        </Caption>
      </div>
    </div>
  );
}

function WithdrawnMark({ side, t }: { readonly side: FixtureSide; readonly t: Translator }) {
  if (side.kind !== "team" || !side.withdrawn) return null;
  return (
    <Badge variant="warning">
      <UserMinusIcon aria-hidden size={12} />
      {t("fixture.side.withdrawn")}
    </Badge>
  );
}

export function ByeRow({
  encounter,
  t,
}: {
  readonly encounter: FixtureEncounterView;
  readonly t: Translator;
}) {
  const resting = encounter.home.kind === "bye" ? encounter.away : encounter.home;
  return (
    <div {...applyStyles(styles.inline)}>
      <CoffeeIcon aria-hidden size={18} {...applyStyles(styles.stateIcon)} />
      <Text weight="semibold">{fixtureByeLabel(encounter.home, encounter.away, t)}</Text>
      <WithdrawnMark side={resting} t={t} />
    </div>
  );
}

function Team({
  side,
  t,
  featured,
}: {
  readonly side: FixtureSide;
  readonly t: Translator;
  readonly featured: boolean;
}) {
  const name = fixtureSideLabel(side, t);
  return (
    <span {...applyStyles(styles.team, featured && styles.featuredTeam)}>
      <WorkspaceClubCrest
        name={name}
        imageUrl={null}
        className={featured ? styles.largeCrest : styles.crest}
      />
      <span {...applyStyles(styles.teamLabel, featured && styles.featuredLabel)}>
        <span>{name}</span>
        <WithdrawnMark side={side} t={t} />
      </span>
    </span>
  );
}

export function EncounterRow({
  competitionId,
  encounter,
  featured,
  organizationId,
  timeZone,
  t,
}: Scope & {
  readonly encounter: FixtureEncounterView;
  readonly featured: boolean;
  readonly timeZone: string;
  readonly t: Translator;
}) {
  const kickoff = new Date(encounter.scheduledStartAt);
  const date = getDateTimeFormat(t.locale, {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(kickoff);
  const time = getDateTimeFormat(t.locale, { timeZone, hour: "2-digit", minute: "2-digit" }).format(
    kickoff,
  );
  const home = <Team side={encounter.home} featured={featured} t={t} />;
  const away = <Team side={encounter.away} featured={featured} t={t} />;
  const slots = t("fixture.slots", { count: encounter.officialMatchCount });
  const closed = encounter.kind === "closed";
  const content = featured ? (
    <>
      <img alt="" data-outline="none" src={stadium} {...applyStyles(styles.stadium)} />
      <span {...applyStyles(styles.inline, styles.featuredDate)}>
        <CalendarBlankIcon aria-hidden size={18} />
        {date}
      </span>
      <span {...applyStyles(styles.matchup)}>
        {home}
        <span {...applyStyles(styles.kickoff)}>
          <Score as="span" align="center" className={styles.time}>
            <time dateTime={encounter.scheduledStartAt}>{time}</time>
          </Score>
          <Caption as="span" className={styles.slots}>
            {slots}
          </Caption>
        </span>
        {away}
      </span>
    </>
  ) : (
    <>
      <time dateTime={encounter.scheduledStartAt} {...applyStyles(styles.date)}>
        <span>{date}</span>
        <strong>{time}</strong>
      </time>
      <span {...applyStyles(styles.teams)}>
        {home}
        <Caption as="span" className={styles.vs}>
          {t("encounter.vs")}
        </Caption>
        {away}
      </span>
      {closed ? (
        <Badge variant="neutral">
          <ProhibitIcon aria-hidden size={12} />
          {t("fixture.closed")}
        </Badge>
      ) : (
        <Caption as="span" className={styles.inline}>
          {slots}
          <CaretRightIcon aria-hidden size={16} />
        </Caption>
      )}
    </>
  );
  if (closed) return <div {...applyStyles(styles.row, styles.rowStatic)}>{content}</div>;
  return (
    <EditableEncounter
      featured={featured}
      encounter={encounter}
      organizationId={organizationId}
      competitionId={competitionId}
    >
      <Link
        aria-label={t("fixture.open", {
          home: fixtureSideAccessibleName(encounter.home, t),
          away: fixtureSideAccessibleName(encounter.away, t),
        })}
        params={{ orgId: organizationId, competitionId, encounterId: encounter.id }}
        from="/orgs/$orgId/competitions/$competitionId/fixture"
        search={fixtureReturnSearch}
        to="/orgs/$orgId/competitions/$competitionId/encounters/$encounterId"
        {...applyStyles(styles.row, featured && styles.featured)}
      >
        {content}
      </Link>
    </EditableEncounter>
  );
}
