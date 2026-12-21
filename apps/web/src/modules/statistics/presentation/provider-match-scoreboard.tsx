import { MatchScore } from "@/shared/presentation/match-score.tsx";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import { applyStyles, vis } from "@futrob/ui";
import { compact as compactStyles } from "./compact-match.styles.ts";
import { MatchClubSide } from "./player-match-row-parts.tsx";
import { styles } from "./player-match-row.styles.ts";
import { matchOutcome } from "./player-match-view.ts";

export function ProviderMatchScore({
  compact = false,
  finalizedLabel,
  item,
  redCardsAway,
  redCardsHome,
  redCardsLabel,
  vsLabel,
}: {
  readonly compact?: boolean;
  readonly finalizedLabel: string;
  readonly item: PlayerRecentProviderMatchDto;
  readonly redCardsAway: number | null;
  readonly redCardsHome: number | null;
  readonly redCardsLabel: string;
  readonly vsLabel: string;
}) {
  const { match } = item;
  const outcome = matchOutcome(item);
  return (
    <div {...applyStyles(compact ? compactStyles.scoreRow : styles.scoreRow, styles.alignScore)}>
      <MatchClubSide
        side="home"
        small={compact}
        imageUrl={match.home.imageUrl}
        name={match.home.name}
        redCards={redCardsHome}
        redCardsLabel={redCardsLabel}
      />
      {compact ? (
        <span data-match-status="finalized" {...applyStyles(vis.srOnly)}>
          {finalizedLabel}
        </span>
      ) : null}
      <MatchScore
        home={match.home.goals}
        away={match.away.goals}
        size={compact ? "compact" : "detail"}
        outcome={outcome}
        separator={vsLabel}
        enter={!compact}
      />
      <MatchClubSide
        side="away"
        small={compact}
        imageUrl={match.away.imageUrl}
        name={match.away.name}
        redCards={redCardsAway}
        redCardsLabel={redCardsLabel}
      />
    </div>
  );
}
