import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import { applyStyles, Badge, InfoTooltip, motion, type Icon } from "@futrob/ui";
import {
  EqualsIcon,
  RectangleIcon,
  SoccerBallIcon,
  TrendDownIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { compact } from "./compact-match.styles.ts";
import { rowTypography, styles } from "./player-match-row.styles.ts";
import {
  playedAppearance,
  showsRedCards,
  type MatchOutcome,
  type ProviderMatchMode,
  type ScoringFeat,
} from "./player-match-view.ts";

export function notPlayedMessage(item: PlayerRecentProviderMatchDto, t: Translator): string | null {
  return item.kind === "not_played" ? t("player.matches.notPlayed") : null;
}

export function listedClubRedCards(
  item: PlayerRecentProviderMatchDto,
  side: "home" | "away" | null,
  column: "home" | "away",
): number | null {
  const appearance = playedAppearance(item);
  return appearance && side === column ? appearance.redCards : null;
}

export function appearanceRedCardsAria(
  item: PlayerRecentProviderMatchDto,
  t: Translator,
): string | null {
  const appearance = playedAppearance(item);
  if (!appearance || !showsRedCards(appearance.redCards) || appearance.redCards === null) {
    return null;
  }
  return `${t("player.matches.metric.redCards")} ${appearance.redCards}`;
}

export function matchTypeBadgeVariant(mode: ProviderMatchMode): "emphasis" | "info" | "neutral" {
  switch (mode) {
    case "leagueMatch":
      return "emphasis";
    case "playoffMatch":
      return "info";
    case "friendlyMatch":
      return "neutral";
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

export function matchOutcomeIcon(outcome: Exclude<MatchOutcome, "unknown">): Icon {
  switch (outcome) {
    case "win":
      return TrophyIcon;
    case "draw":
      return EqualsIcon;
    case "loss":
      return TrendDownIcon;
    default: {
      const _exhaustive: never = outcome;
      return _exhaustive;
    }
  }
}

export function MatchOutcomeCaption({
  label,
  outcome,
}: {
  readonly label: string;
  readonly outcome: Exclude<MatchOutcome, "unknown">;
}) {
  const OutcomeIcon = matchOutcomeIcon(outcome);
  return (
    <span
      data-match-outcome={outcome}
      {...applyStyles(rowTypography.caption, styles.outcome, compact.outcome, compact[outcome])}
    >
      <OutcomeIcon
        aria-hidden="true"
        data-match-outcome-icon={outcome}
        {...applyStyles(styles.outcomeIcon)}
      />
      {label}
    </span>
  );
}

export function MatchClubSide({
  side,
  small,
  imageUrl,
  name,
  redCards,
  redCardsLabel,
}: {
  readonly side: "home" | "away";
  readonly small: boolean;
  readonly imageUrl: string | null;
  readonly name: string;
  readonly redCards: number | null;
  readonly redCardsLabel: string;
}) {
  return (
    <div
      {...applyStyles(
        styles.club,
        small ? compact.club : styles.detailClub,
        !small && (side === "home" ? motion.home : motion.away),
        small && side === "home" && compact.home,
      )}
    >
      <ClubCrestAvatar
        className={[styles.crest, small ? compact.crest : styles.detailCrest]}
        imageUrl={imageUrl}
        name={name}
      />
      <MatchClubMeta small={small} name={name} redCards={redCards} redCardsLabel={redCardsLabel} />
    </div>
  );
}

function MatchClubMeta({
  small,
  name,
  redCards,
  redCardsLabel,
}: {
  readonly small: boolean;
  readonly name: string;
  readonly redCards: number | null;
  readonly redCardsLabel: string;
}) {
  const showRed = showsRedCards(redCards);

  return (
    <div {...applyStyles(styles.clubMeta)}>
      <p
        title={name}
        {...applyStyles(
          rowTypography.subtitle,
          styles.clubName,
          small ? compact.clubName : styles.detailName,
        )}
      >
        {name}
      </p>
      {showRed && redCards !== null ? (
        <span
          aria-label={`${redCardsLabel} ${redCards}`}
          data-metric="recent-red"
          {...applyStyles(rowTypography.caption, styles.red)}
        >
          <RectangleIcon
            aria-hidden
            data-card-icon="red"
            weight="fill"
            {...applyStyles(styles.redIcon)}
          />
          {redCards}
        </span>
      ) : null}
    </div>
  );
}

export function ScoringFeatBadge({
  highlight,
  feat,
  featLabel,
  scorerName,
  goals,
  t,
}: {
  readonly highlight: boolean;
  readonly feat: ScoringFeat;
  readonly featLabel: string;
  readonly goals: number | null;
  readonly scorerName: string | null;
  readonly t: Translator;
}) {
  const surface = applyStyles(styles.onPitchSurface);
  const badge = (
    <Badge
      className={surface.className}
      data-feat-scorer={scorerName ?? undefined}
      data-scoring-feat={feat}
      style={surface.style}
      variant="warning"
    >
      <SoccerBallIcon aria-hidden="true" {...applyStyles(highlight && motion.confirm)} />
      {featLabel}
    </Badge>
  );
  if (scorerName === null || goals === null) return badge;
  return (
    <InfoTooltip
      trigger={
        <button type="button" {...applyStyles(styles.featTrigger)}>
          {badge}
        </button>
      }
      icon={<SoccerBallIcon size={16} aria-hidden />}
    >
      <strong>{scorerName}</strong> ·{" "}
      {t("player.matches.contributions.goalsOnly", { count: goals })}
    </InfoTooltip>
  );
}
