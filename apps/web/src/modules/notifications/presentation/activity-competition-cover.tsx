import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { TrophyIcon } from "@phosphor-icons/react";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import type { CompetitionDto } from "@futrob/api-contracts";
import { competitionCoverSrc } from "@/modules/competitions/presentation/competition-cover-assets.ts";
const styles = stylex.create({
  cover: {
    width: "2rem",
    height: "2.5rem",
    objectFit: "contain",
    color: colors.primary,
    flexShrink: 0,
  },
  compact: { width: "1.375rem", height: "1.625rem" },
});
export function ActivityCompetitionCover({
  competition,
  compact,
}: {
  readonly competition?: CompetitionDto;
  readonly compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return competition && !failed ? (
    <img
      alt=""
      data-outline="none"
      src={competitionCoverSrc(competition.cover)}
      onError={() => setFailed(true)}
      {...applyStyles(styles.cover, compact && styles.compact)}
    />
  ) : (
    <TrophyIcon aria-hidden {...applyStyles(styles.cover, compact && styles.compact)} />
  );
}
