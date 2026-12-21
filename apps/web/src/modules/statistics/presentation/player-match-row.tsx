"use client";

import { usePlayerMatchContext } from "./player-matches-context.ts";
import { Link } from "@tanstack/react-router";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import { applyStyles, Badge, typography } from "@futrob/ui";
import { ArrowRightIcon, PlugsIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { MATCH_OUTCOME_KEYS, MATCH_TYPE_KEYS, SCORING_FEAT_KEYS } from "./player-match-copy.ts";
import {
  appearanceRedCardsAria,
  listedClubRedCards,
  MatchOutcomeCaption,
  matchTypeBadgeVariant,
  notPlayedMessage,
  ScoringFeatBadge,
} from "./player-match-row-parts.tsx";
import { compact } from "./compact-match.styles.ts";
import { rowTypography, styles } from "./player-match-row.styles.ts";
import { ProviderMatchScore } from "./provider-match-scoreboard.tsx";
import {
  appearanceScoringFeat,
  isDnfMatch,
  matchMvpDisplayName,
  matchOutcome,
  playerMatchSide,
  playedAppearance,
  providerMatchMode,
  scoringFeatPlayerName,
  type MatchSortOrder,
  type PlayerMatchesView,
} from "./player-match-view.ts";
import { MatchPitchSurface } from "@/shared/presentation/match-pitch-surface.tsx";
import { MatchAppearanceStrip } from "./player-match-appearance.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export function ProviderMatchRow({
  dateTimeFormat,
  item,
  numberFormat,
  sortOrder,
  showMatchType,
  variant = "list",
  t,
  view,
}: {
  readonly dateTimeFormat: Intl.DateTimeFormat;
  readonly item: PlayerRecentProviderMatchDto;
  readonly numberFormat: Intl.NumberFormat;
  readonly sortOrder: MatchSortOrder;
  readonly showMatchType: boolean;
  readonly variant?: "list" | "detail";
  readonly t: Translator;
  readonly view: PlayerMatchesView;
}) {
  const isList = variant === "list";
  const context = usePlayerMatchContext();
  const { match } = item;
  const occurredAt = new Date(match.occurredAt);
  const mode = providerMatchMode(item);
  const typeLabel = showMatchType && mode ? t(MATCH_TYPE_KEYS[mode]) : null;
  const outcome = matchOutcome(item);
  const outcomeLabel = outcome === "unknown" ? null : t(MATCH_OUTCOME_KEYS[outcome]);
  const feat = appearanceScoringFeat(item);
  const featLabel = feat ? t(SCORING_FEAT_KEYS[feat]) : null;
  const featScorerName = scoringFeatPlayerName(item);
  const mvpName = matchMvpDisplayName(item);
  const mvpLabel = mvpName ? t("player.matches.mvp.named", { name: mvpName }) : null;
  const dnf = isDnfMatch(item);
  const notPlayedLabel = notPlayedMessage(item, t);
  const side = playerMatchSide(item);
  const formattedDate = dateTimeFormat.format(occurredAt);
  const accessibleName = [
    match.home.name,
    String(match.home.goals),
    t("player.matches.vs"),
    String(match.away.goals),
    match.away.name,
    t("player.matches.finalized"),
    typeLabel,
    notPlayedLabel,
    outcomeLabel,
    dnf ? t("player.matches.dnf") : null,
    featLabel,
    mvpLabel,
    appearanceRedCardsAria(item, t),
    formattedDate,
  ]
    .filter((part): part is string => part !== null)
    .join(" ");

  const { locale } = useI18n();
  const timeLabel = isList
    ? getDateTimeFormat(locale === "en" ? "en-GB" : "es-ES", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        hourCycle: "h23",
      }).format(occurredAt)
    : formattedDate;
  const type =
    isList && typeLabel && mode ? (
      <Badge
        className={[typography.caption, compact.type]}
        data-match-type={mode}
        key="type"
        variant={matchTypeBadgeVariant(mode)}
      >
        {typeLabel}
      </Badge>
    ) : null;
  const result =
    outcomeLabel && outcome !== "unknown" ? (
      <MatchOutcomeCaption key="outcome" label={outcomeLabel} outcome={outcome} />
    ) : null;
  const missed = notPlayedLabel ? (
    <span
      data-played="false"
      key="played"
      {...applyStyles(rowTypography.caption, styles.muted, compact.missed)}
    >
      <span {...applyStyles(styles.medium)}>{notPlayedLabel}</span>
    </span>
  ) : null;
  const disconnect = dnf ? (
    <span
      aria-label={t("player.matches.dnf")}
      data-match-dnf=""
      key="dnf"
      title={t("player.matches.dnf")}
      {...applyStyles(styles.dnf)}
    >
      <PlugsIcon aria-hidden="true" {...applyStyles(styles.dnfIcon)} />
    </span>
  ) : null;
  const time = (
    <time
      dateTime={occurredAt.toISOString()}
      key="when"
      {...applyStyles(rowTypography.caption, styles.when)}
    >
      <span {...applyStyles(styles.medium)}>{timeLabel}</span>
    </time>
  );
  const score = (
    <ProviderMatchScore
      compact={isList}
      finalizedLabel={t("player.matches.finalized")}
      item={item}
      redCardsAway={listedClubRedCards(item, side, "away")}
      redCardsHome={listedClubRedCards(item, side, "home")}
      redCardsLabel={t("player.matches.metric.redCards")}
      vsLabel={t("player.matches.vs")}
    />
  );
  const achievement =
    featLabel && feat ? (
      <ScoringFeatBadge
        highlight={!isList}
        goals={playedAppearance(item)?.goals ?? null}
        feat={feat}
        featLabel={featLabel}
        scorerName={featScorerName}
        t={t}
      />
    ) : null;

  return (
    <li aria-label={accessibleName} {...applyStyles(styles.item)}>
      <MatchPitchSurface
        away={{ imageUrl: match.away.imageUrl, name: match.away.name }}
        className={[styles.card, isList && compact.card]}
        home={{ imageUrl: match.home.imageUrl, name: match.home.name }}
      >
        {isList ? (
          <div {...applyStyles(compact.content)}>
            <Link
              aria-label={t("player.matches.openMatchLabel", {
                away: match.away.name,
                awayGoals: match.away.goals,
                home: match.home.name,
                homeGoals: match.home.goals,
              })}
              data-match-chevron=""
              params={{
                providerKey: match.provider.key,
                externalMatchId: match.provider.externalMatchId,
              }}
              search={{ ...context, view, sort: sortOrder }}
              state={(previous) => ({
                playerListScrollKey: previous.playerListScrollKey ?? previous.__TSR_key,
              })}
              to="/player/matches/$providerKey/$externalMatchId"
              {...applyStyles(compact.link)}
            />
            <div {...applyStyles(compact.typeAndTime)}>
              {type}
              {time}
              {disconnect}
            </div>
            {score}
            <div {...applyStyles(compact.meta)}>
              {achievement ? <span {...applyStyles(compact.scorer)}>{achievement}</span> : null}
              {result}
            </div>
            <div {...applyStyles(compact.appearance)}>
              {missed}
              <MatchAppearanceStrip
                item={item}
                mvpLabel={mvpLabel}
                numberFormat={numberFormat}
                t={t}
              />
              <span aria-hidden {...applyStyles(typography.caption, compact.open)}>
                <span {...applyStyles(compact.openLabel)}>{t("player.matches.openMatch")}</span>
                <ArrowRightIcon size={16} />
              </span>
            </div>
          </div>
        ) : (
          <div {...applyStyles(styles.body)}>
            <div {...applyStyles(styles.header)}>
              <div {...applyStyles(styles.badges)}>
                {result}
                {missed}
                {disconnect}
                {achievement}
              </div>
              <div {...applyStyles(rowTypography.caption, styles.meta)}>
                {typeLabel ? (
                  <span data-match-type={mode} {...applyStyles(styles.medium)}>
                    {typeLabel} ·{" "}
                  </span>
                ) : null}
                {time}
              </div>
            </div>
            {score}
            <span
              data-match-status="finalized"
              {...applyStyles(rowTypography.caption, styles.status)}
            >
              {t("player.matches.finalized")}
            </span>
          </div>
        )}
      </MatchPitchSurface>
    </li>
  );
}
