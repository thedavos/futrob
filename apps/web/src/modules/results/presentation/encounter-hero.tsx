import { MatchScore, MatchMarker } from "@/shared/presentation/match-score.tsx";
import type { ComponentProps } from "react";
import type { EncounterViewDto, OfficialSelectionViewDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Caption,
  motion,
  Card,
  Text,
  typography,
  vis,
  type Icon,
} from "@futrob/ui";
import {
  CalendarBlankIcon,
  GlobeHemisphereWestIcon,
  SoccerBallIcon,
  ClockIcon,
  ProhibitIcon,
  ScalesIcon,
  SealCheckIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import trophy from "@/assets/trophy.webp";
import { WorkspaceClubCrest, ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { MatchPitchSurface } from "@/shared/presentation/match-pitch-surface.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { SelectionStatus } from "./encounter-approval.ts";
import { EncounterNextStep, type NextStepProps } from "./encounter-next-step.tsx";
import { TeamShield, TeamWatermark } from "@/shared/presentation/competition-team-shield.tsx";
import { heroStyles as styles } from "./encounter-hero.styles.ts";
import type { EncounterPreview, ScoreOutcome, TeamScore } from "@futrob/sdk";
import type { Formats } from "./encounter-parts.tsx";

type HeroStatus = {
  readonly variant: ComponentProps<typeof Badge>["variant"];
  readonly icon: Icon;
  readonly label: string;
};

function heroStatusOf(status: SelectionStatus | null, t: Translator): HeroStatus {
  switch (status) {
    case "approved":
      return { variant: "approved", icon: SealCheckIcon, label: t("encounter.selection.approved") };
    case "disputed":
      return {
        variant: "destructive",
        icon: WarningIcon,
        label: t("encounter.selection.status.disputed"),
      };
    case "organizer_review":
      return {
        variant: "warning",
        icon: ScalesIcon,
        label: t("encounter.selection.status.organizer_review"),
      };
    case "awaiting_opponent_confirmation":
      return {
        variant: "info",
        icon: ClockIcon,
        label: t("encounter.selection.status.awaiting_opponent_confirmation"),
      };
    case "voided":
      return {
        variant: "destructive",
        icon: ProhibitIcon,
        label: t("encounter.selection.status.voided"),
      };
    case "selection_in_progress":
    case "candidates_available":
    case "awaiting_provider_data":
    case "confirmed":
      return {
        variant: "neutral",
        icon: ClockIcon,
        label: t(`encounter.selection.status.${status}`),
      };
    case null:
      return { variant: "neutral", icon: ClockIcon, label: t("encounter.status.scheduled") };
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function seriesLabelOf(view: EncounterViewDto, t: Translator): string {
  const count = view.officialMatches.length;
  if (count <= 1) return t("encounter.hero.seriesSingle");
  if (view.resolutionMode === null) return t("encounter.hero.seriesUnknown", { count });
  if (view.resolutionMode === "aggregate_score") {
    return t("encounter.hero.seriesAggregate", { count });
  }
  return t("encounter.hero.seriesIndependent", { count });
}

function outcomeLabelOf(outcome: ScoreOutcome, view: EncounterViewDto, t: Translator): string {
  return outcome === "draw"
    ? t("encounter.outcome.draw")
    : t("encounter.outcome.win", { team: view[outcome].name });
}

export function EncounterHero({
  reader,
  operator,
  pendingChange,
  team,
  canReview,
  preview,
  candidates,
  approvedPreview,
  formats,
  selectionView,
  status: encounterStatus,
  t,
  view,
}: {
  readonly operator: boolean;
  readonly reader: boolean;
  readonly pendingChange: boolean;
  readonly team: NextStepProps["team"];
  readonly canReview: boolean;
  readonly candidates: NextStepProps["candidates"];
  readonly preview: EncounterPreview;
  readonly approvedPreview: EncounterPreview | null;
  readonly formats: Formats;
  readonly selectionView: OfficialSelectionViewDto | null;
  /** Reconciled by `encounterStatusOf`, so the badge matches the rest of the page. */
  readonly status: SelectionStatus | null;
  readonly t: Translator;
  readonly view: EncounterViewDto;
}) {
  const start = new Date(view.scheduledStartAt);
  const round =
    view.round &&
    (view.round.total
      ? t("encounter.roundOf", { number: view.round.number, total: view.round.total })
      : t("encounter.round", { number: view.round.number }));
  const homeLabel = t("encounter.side.home");
  const official = encounterStatus === "approved";
  const pending = encounterStatus === null && pendingChange;
  const status = heroStatusOf(encounterStatus, t);
  const StatusIcon = status.icon;

  const scores = approvedPreview?.slots.filter((slot) => slot.kind === "scored") ?? [];
  const approvedSeries = approvedPreview?.series ?? null;
  const heroScore: { readonly score: TeamScore; readonly caption: string } | null =
    approvedSeries?.kind === "single"
      ? {
          score: approvedSeries.score,
          caption: reader
            ? outcomeLabelOf(approvedSeries.outcome, view, t)
            : t("encounter.hero.officialMeta", {
                outcome: outcomeLabelOf(approvedSeries.outcome, view, t),
              }),
        }
      : approvedSeries?.kind === "aggregate"
        ? {
            score: approvedSeries.total,
            caption: t("encounter.hero.officialAggregate", {
              outcome: outcomeLabelOf(approvedSeries.outcome, view, t),
            }),
          }
        : null;

  const nextStep = !reader && (
    <EncounterNextStep
      operator={operator}
      view={view}
      selection={selectionView}
      status={encounterStatus}
      team={team}
      canReview={canReview}
      candidates={candidates}
      preview={preview}
      t={t}
      formats={formats}
    />
  );
  return (
    <>
      <Card className={[styles.hero, operator && styles.compactHero]}>
        <MatchPitchSurface
          watermarks={
            <>
              <TeamWatermark
                side="home"
                name={view.home.name}
                imageUrl={view.home.externalClub?.imageUrl}
              />
              <TeamWatermark
                side="away"
                name={view.away.name}
                imageUrl={view.away.externalClub?.imageUrl}
              />
            </>
          }
        >
          <div {...applyStyles(styles.heroBody, operator && styles.compactBody)}>
            <div {...applyStyles(styles.heroTop)}>
              <div
                {...applyStyles(
                  typography.label,
                  styles.competition,
                  operator && styles.compactCompetition,
                )}
              >
                <img src={trophy} alt="" data-outline="none" {...applyStyles(styles.trophy)} />
                <span>
                  <span {...applyStyles(!!round && !operator && styles.name)}>
                    {view.competition.name}
                    {round && " · "}
                  </span>
                  {round}
                </span>
              </div>
              {reader ? (
                <span
                  {...applyStyles(
                    typography.label,
                    styles.status,
                    official && styles.approved,
                    pending && styles.pending,
                  )}
                >
                  <StatusIcon aria-hidden="true" size={15} />
                  {official
                    ? t("encounters.list.status.official")
                    : pending
                      ? t("encounter.detail.pending")
                      : status.label}
                </span>
              ) : (
                <Badge variant={status.variant}>
                  <StatusIcon aria-hidden="true" />
                  {operator && encounterStatus === "voided"
                    ? t("encounter.selection.history.action.voided")
                    : status.label}
                </Badge>
              )}
            </div>

            <div {...applyStyles(styles.matchup)}>
              <TeamIdentity home compact={operator} label={homeLabel} side={view.home} />
              <div {...applyStyles(styles.centerScore, motion.score)}>
                {heroScore ? (
                  <>
                    <span {...applyStyles(vis.srOnly)}>
                      {`${heroScore.score.home}–${heroScore.score.away}`}
                    </span>
                    <span aria-hidden="true">
                      <MatchScore
                        size="detail"
                        home={heroScore.score.home}
                        away={heroScore.score.away}
                      />
                    </span>
                    <Caption as="span" className={styles.sub}>
                      {heroScore.caption}
                    </Caption>
                  </>
                ) : (
                  <>
                    {scores.length ? (
                      scores.map((slot) => (
                        <span key={slot.slot}>
                          <span {...applyStyles(vis.srOnly)}>
                            {t("encounter.slot.label", { slot: slot.slot })}
                          </span>
                          <MatchScore
                            home={slot.score.home}
                            away={slot.score.away}
                            size="compact"
                          />
                        </span>
                      ))
                    ) : (
                      <MatchMarker size="detail">
                        <time dateTime={view.scheduledStartAt}>{formats.clock.format(start)}</time>
                      </MatchMarker>
                    )}
                    <Caption as="span" className={styles.sub}>
                      {scores.length ? t("encounter.slots.title") : t("encounter.detail.kickoff")}
                    </Caption>
                  </>
                )}
              </div>
              <TeamIdentity compact={operator} label={t("encounter.side.away")} side={view.away} />
            </div>
          </div>
        </MatchPitchSurface>
        {operator ? (
          <div {...applyStyles(typography.caption, styles.ribbon)}>
            <span {...applyStyles(styles.factLabel)}>
              <CalendarBlankIcon aria-hidden size={15} />
              <time dateTime={view.scheduledStartAt} {...applyStyles(styles.dateText)}>
                {formats.day.format(start)}
                {scores.length > 0 && " · " + formats.clock.format(start)}
              </time>
            </span>
            <span {...applyStyles(styles.factLabel)}>
              <ClockIcon aria-hidden size={15} />
              {view.competition.timeZone}
            </span>
            <span {...applyStyles(styles.factLabel)}>
              <SoccerBallIcon aria-hidden size={15} />
              {seriesLabelOf(view, t)}
            </span>
          </div>
        ) : (
          <div {...applyStyles(styles.heroMeta)}>
            <dl {...applyStyles(styles.fact, styles.date)}>
              <dt {...applyStyles(typography.caption, styles.factLabel)}>
                <CalendarBlankIcon aria-hidden="true" size={15} />
                {t("encounter.detail.date")}
              </dt>
              <dd {...applyStyles(styles.factValue)}>
                <time dateTime={view.scheduledStartAt} {...applyStyles(styles.dateText)}>
                  {formats.day.format(start)}
                  {scores.length > 0 && " · " + formats.clock.format(start)}
                </time>
              </dd>
            </dl>
            <dl {...applyStyles(styles.fact, styles.divided)}>
              <dt {...applyStyles(typography.caption, styles.factLabel)}>
                <GlobeHemisphereWestIcon aria-hidden="true" size={15} />
                {t("player.competitions.detail.meta.timeZone")}
              </dt>
              <dd {...applyStyles(styles.factValue)}>{view.competition.timeZone}</dd>
            </dl>
            <dl {...applyStyles(styles.fact, styles.divided, styles.format)}>
              <dt {...applyStyles(typography.caption, styles.factLabel)}>
                <SoccerBallIcon aria-hidden="true" size={15} />
                {t("player.competitions.detail.meta.format")}
              </dt>
              <dd {...applyStyles(styles.factValue)}>{seriesLabelOf(view, t)}</dd>
            </dl>
          </div>
        )}
        {!operator && nextStep}
      </Card>
      {operator && nextStep}
    </>
  );
}

function TeamIdentity({
  home = false,
  compact,
  label,
  side,
}: {
  readonly compact: boolean;
  readonly label: string;
  readonly side: EncounterViewDto["home"];
  readonly home?: boolean;
}) {
  return (
    <div {...applyStyles(styles.team, home ? motion.home : motion.away)}>
      {compact ? (
        <WorkspaceClubCrest
          className={styles.compactCrest}
          name={side.name}
          imageUrl={side.externalClub?.imageUrl ?? null}
        />
      ) : (
        <span {...applyStyles(styles.crest)}>
          {side.externalClub?.imageUrl ? (
            <ClubCrestAvatar
              className={styles.image}
              imageUrl={side.externalClub.imageUrl}
              name={side.name}
            />
          ) : (
            <TeamShield name={side.name} />
          )}
        </span>
      )}
      <Text
        tone="default"
        weight="semibold"
        className={[styles.teamName, compact && styles.compactName]}
      >
        {side.name}
      </Text>
      <Caption as="span">{label}</Caption>
    </div>
  );
}
