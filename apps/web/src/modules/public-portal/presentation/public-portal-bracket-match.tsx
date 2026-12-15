import type { Ref } from "react";
import { ArrowDownIcon } from "@phosphor-icons/react";
import type { PublicBracketSideDto, PublicMatchScoreDto } from "@futrob/api-contracts";
import { applyStyles, Caption, Card, Score, Text, typography } from "@futrob/ui";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { timeZoneCity } from "@/shared/presentation/time-zone-options.ts";
import { BRACKET_STATUS_ICON, publicBracketStatusLabel } from "./public-portal-bracket-canvas.tsx";
import { BracketListTrigger } from "./public-portal-bracket-list.tsx";
import {
  publicBracketNodeStatus,
  type PublicBracketNode,
  type PublicBracketStageLayout,
} from "./public-portal-bracket-model.ts";
import { bracketSideLabel, kickoffLabel, scoreLabel } from "./public-portal-model.ts";
import { PortalKickoffComparison } from "./public-portal-shared.tsx";
import { PortalMatchScore } from "./public-portal-matchup.tsx";
import { matchStyles as styles } from "./public-portal-bracket-match.styles.ts";

export function BracketSide({
  side,
  compactWinner = false,
  home = false,
  stacked = false,
}: {
  readonly compactWinner?: boolean;
  readonly stacked?: boolean;
  readonly side: PublicBracketSideDto;
  readonly home?: boolean;
}) {
  const { t } = useI18n();
  const known = side.kind === "team";
  return (
    <div {...applyStyles(styles.team, home && styles.home, stacked && styles.stackedTeam)}>
      {known ? (
        <ClubCrestAvatar
          name={side.name}
          imageUrl={null}
          className={styles.crest}
          fallbackClassName={styles.initials}
        />
      ) : stacked && side.kind === "winner" ? (
        <span aria-hidden="true" {...applyStyles(styles.crest, styles.unknownCrest)}>
          ?
        </span>
      ) : null}
      <Text
        weight={known ? "bold" : "medium"}
        tone={known ? "default" : "muted"}
        className={[styles.sideLabel, known && styles.name]}
      >
        {compactWinner && side.kind === "winner"
          ? t("portal.bracket.side.winnerShort", { order: side.order })
          : bracketSideLabel(side, t)}
      </Text>
    </div>
  );
}

export function MatchScores({
  scores,
  stacked = false,
}: {
  readonly scores: readonly PublicMatchScoreDto[];
  readonly stacked?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.scores, stacked && styles.stackedScores)}>
      {scores.map((leg, index) => (
        <div key={index} {...applyStyles(!stacked && styles.leg, stacked && styles.stackedLeg)}>
          {scores.length > 1 ? (
            <Caption as="span">
              {t(index === 0 ? "portal.bracket.firstLeg" : "portal.bracket.secondLeg")}
            </Caption>
          ) : null}
          <Score
            as="span"
            align="center"
            className={[styles.score, stacked && styles.detailScore]}
            aria-label={t("portal.encounter.score", { score: scoreLabel([leg]) })}
          >
            {leg.homeGoals}
            <span {...applyStyles(styles.dash)}>–</span>
            {leg.awayGoals}
          </Score>
        </div>
      ))}
    </div>
  );
}

export function TournamentTime({
  iso,
  timeZone,
}: {
  readonly iso: string;
  readonly timeZone: string;
}) {
  const { locale, t } = useI18n();
  return (
    <time dateTime={iso} title={timeZone}>
      {t("portal.bracket.kickoff", {
        date: kickoffLabel(iso, timeZone, locale),
        city: timeZoneCity(timeZone),
      })}
    </time>
  );
}

type DrawJump = { readonly ref: Ref<HTMLButtonElement>; readonly onClick: () => void };

function BracketMatch({
  node,
  timeZone,
  featured,
  listStage,
  jump,
}: {
  readonly node: PublicBracketNode;
  readonly timeZone: string;
  readonly featured: boolean;
  readonly listStage?: PublicBracketStageLayout["kind"];
  readonly jump?: DrawJump;
}) {
  const { t } = useI18n();
  const { encounter, round } = node;
  const { scheduledStartAt: iso, home, away } = encounter;
  const status = publicBracketNodeStatus(encounter);
  const Icon = BRACKET_STATUS_ICON[status];
  const official = status === "official";
  const label = `${t("portal.bracket.round", { round: round.number })} · ${t("portal.bracket.encounter", { order: encounter.order })}`;
  const spotlight = featured && encounter.status === "scheduled" && status !== "bye";
  const meta = (
    <div {...applyStyles(styles.meta, (spotlight || status === "bye") && styles.header)}>
      {jump ? (
        <button
          type="button"
          ref={jump.ref}
          onClick={jump.onClick}
          aria-label={t("portal.bracket.locate", { label })}
          {...applyStyles(typography.caption, styles.tieAction)}
        >
          {label}
          <ArrowDownIcon aria-hidden="true" size={14} />
        </button>
      ) : listStage ? (
        <BracketListTrigger node={node} stage={listStage} label={label} />
      ) : (
        <Text
          look="caption"
          tone={spotlight ? "default" : "muted"}
          weight={spotlight ? "semibold" : "medium"}
        >
          {label}
        </Text>
      )}
      <Caption as="span" className={styles.status}>
        <Icon
          aria-hidden="true"
          size={15}
          {...applyStyles(styles.icon, official && styles.official)}
        />
        {publicBracketStatusLabel(status, t)}
      </Caption>
    </div>
  );

  if (spotlight) {
    return (
      <section aria-label={label}>
        <div {...applyStyles(styles.feature)}>
          {meta}
          <div {...applyStyles(styles.matchup)}>
            <BracketSide side={home} home />
            <PortalMatchScore score={null} />
            <BracketSide side={away} />
          </div>
        </div>
        <PortalKickoffComparison iso={iso} timeZone={timeZone} />
      </section>
    );
  }

  // Keep names in the same order as every published leg, including an away winner.
  const sides = { home: bracketSideLabel(home, t), away: bracketSideLabel(away, t) };
  const winner = official ? encounter.winner : null;
  const headline =
    status === "bye"
      ? home.kind === "bye"
        ? sides.away
        : sides.home
      : winner
        ? t(winner === "home" ? "portal.bracket.homeWon" : "portal.bracket.awayWon", sides)
        : t("bracket.list.matchup", sides);

  return (
    <section aria-label={label} {...applyStyles(styles.history)}>
      <div {...applyStyles(styles.details, status === "bye" && styles.byeDetails)}>
        {meta}
        <Text weight="semibold" className={styles.headline}>
          {headline}
        </Text>
        {official && !winner ? <Caption as="span">{t("portal.bracket.undecided")}</Caption> : null}
      </div>
      {official && encounter.score?.length ? <MatchScores scores={encounter.score} /> : null}
      {status !== "bye" ? (
        <Caption as="span" className={styles.competitionTime}>
          <TournamentTime iso={iso} timeZone={timeZone} />
        </Caption>
      ) : null}
    </section>
  );
}

export function BracketPath({
  entries,
  list,
  timeZone,
  jump,
}: {
  readonly jump?: DrawJump;
  readonly list?: boolean;
  readonly entries: readonly {
    readonly stage: PublicBracketStageLayout["kind"];
    readonly node: PublicBracketNode;
  }[];
  readonly timeZone: string;
}) {
  return (
    <Card className={styles.path}>
      {entries.map(({ stage, node }, index) => (
        <BracketMatch
          key={`${stage}-${node.id}`}
          node={node}
          listStage={list ? stage : undefined}
          jump={index === 0 ? jump : undefined}
          timeZone={timeZone}
          featured={index === 0}
        />
      ))}
    </Card>
  );
}
