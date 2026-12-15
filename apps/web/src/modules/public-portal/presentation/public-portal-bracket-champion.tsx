import { useHydrated } from "@tanstack/react-router";
import { ArrowsOutSimpleIcon, TrophyIcon } from "@phosphor-icons/react";
import { AdaptiveDialogTrigger, applyStyles, Caption, Text, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  PUBLIC_BRACKET_GEOMETRY,
  publicBracketNodeStatus,
  type PublicBracketNode,
  type PublicBracketStageLayout,
} from "./public-portal-bracket-model.ts";
import { matchStyles } from "./public-portal-bracket-match.styles.ts";
import {
  bracketStyles as styles,
  bracketPercent,
  bracketRem,
  PUBLIC_BRACKET_HEADINGS_HEIGHT,
} from "./public-portal-bracket.styles.ts";

export function isConfirmedBracketFinal(node: PublicBracketNode, championName: string | null) {
  const { encounter } = node;
  if (
    !node.isFinal ||
    !championName ||
    publicBracketNodeStatus(encounter) !== "official" ||
    !encounter.winner
  ) {
    return false;
  }
  const winner = encounter[encounter.winner];
  return winner.kind === "team" && winner.name === championName;
}

export function BracketChampion({
  stage,
  championName,
  view,
}: {
  readonly stage: PublicBracketStageLayout;
  readonly championName: string | null;
  readonly view: "canvas" | "list";
}) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const { champion } = stage;
  if (!champion) return null;

  const canvas = view === "canvas";
  const final = stage.nodes.find((node) => node.id === champion.finalId);
  const canOpen = hydrated && final && isConfirmedBracketFinal(final, championName);
  const title = t("bracket.champion.title");
  const name = championName ?? t("bracket.champion.pending");
  return (
    <div
      role="group"
      aria-label={`${title} · ${name}`}
      tabIndex={canvas && !canOpen ? -1 : undefined}
      data-round={canvas && !canOpen ? "champion" : undefined}
      {...applyStyles(
        canvas ? styles.champion : styles.listChampion,
        championName !== null && styles.championWon,
        canvas &&
          styles.nodeWidth(bracketPercent(PUBLIC_BRACKET_GEOMETRY.championWidth, stage.width)),
        canvas &&
          styles.at(
            bracketPercent(champion.x, stage.width),
            bracketRem(champion.y + PUBLIC_BRACKET_HEADINGS_HEIGHT),
          ),
      )}
    >
      <TrophyIcon
        aria-hidden="true"
        weight={championName ? "fill" : "regular"}
        {...applyStyles(styles.championIcon, championName !== null && styles.championIconWon)}
      />
      <div {...applyStyles(styles.championIdentity)}>
        <Caption as="p">{title}</Caption>
        <Text
          as="p"
          className={styles.championName}
          tone={championName ? "default" : "muted"}
          weight={championName || !canvas ? "semibold" : "medium"}
        >
          {name}
        </Text>
      </div>
      {canOpen ? (
        <AdaptiveDialogTrigger
          data-round={canvas ? "champion" : undefined}
          payload={{ stage: stage.kind, id: final.id }}
          {...applyStyles(
            typography.caption,
            matchStyles.tieAction,
            styles.finalAction,
            !canvas && styles.listFinalAction,
          )}
        >
          {t("portal.bracket.viewFinal")}
          <ArrowsOutSimpleIcon aria-hidden="true" size={14} />
        </AdaptiveDialogTrigger>
      ) : null}
    </div>
  );
}
