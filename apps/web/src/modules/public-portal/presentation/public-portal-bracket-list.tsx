import { useHydrated } from "@tanstack/react-router";
import { ArrowsOutSimpleIcon } from "@phosphor-icons/react";
import { AdaptiveDialogTrigger, applyStyles, Caption, Heading, Text, typography } from "@futrob/ui";
import type { PublicBracketSideDto } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  publicBracketNodeStatus,
  isBracketBye,
  type PublicBracketNode,
  type PublicBracketStageLayout,
} from "./public-portal-bracket-model.ts";
import {
  bracketTieTriggerProps,
  BRACKET_STATUS_ICON,
  publicBracketStatusLabel,
} from "./public-portal-bracket-canvas.tsx";
import { bracketSideLabel, kickoffLabel } from "./public-portal-model.ts";
import { matchStyles } from "./public-portal-bracket-match.styles.ts";
import { BracketChampion } from "./public-portal-bracket-champion.tsx";
import { bracketStyles } from "./public-portal-bracket.styles.ts";
import { PortalMatchScore, PortalMatchTeam } from "./public-portal-matchup.tsx";
import { PortalRowClocks, useKickoffZone } from "./public-portal-shared.tsx";
import { sharedStyles } from "./public-portal-shared.styles.ts";

function ListSide({
  side,
  home = false,
}: {
  readonly side: PublicBracketSideDto;
  readonly home?: boolean;
}) {
  const { t } = useI18n();
  if (side.kind === "bye") return null;
  if (side.kind === "team") return <PortalMatchTeam name={side.name} home={home} layout="row" />;
  return (
    <Text
      tone="muted"
      className={[sharedStyles.side, home ? sharedStyles.sideHome : sharedStyles.sideAway]}
    >
      {bracketSideLabel(side, t)}
    </Text>
  );
}

export function BracketListTrigger({
  node,
  stage,
  label,
}: {
  readonly node: PublicBracketNode;
  readonly stage: PublicBracketStageLayout["kind"];
  readonly label: string;
}) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  if (!hydrated) return <Caption as="span">{label}</Caption>;
  return (
    <AdaptiveDialogTrigger
      {...bracketTieTriggerProps(node, stage, t, "list")}
      {...applyStyles(typography.caption, matchStyles.tieAction)}
    >
      {label}
      <ArrowsOutSimpleIcon aria-hidden="true" size={14} />
    </AdaptiveDialogTrigger>
  );
}

function ListTie({
  node,
  stage,
  timeZone,
  viewerZone,
}: {
  readonly node: PublicBracketNode;
  readonly stage: PublicBracketStageLayout["kind"];
  readonly timeZone: string;
  readonly viewerZone: string;
}) {
  const { locale, t } = useI18n();
  const { encounter } = node;
  const status = publicBracketNodeStatus(encounter);
  const StatusIcon = BRACKET_STATUS_ICON[status];
  const official = status === "official";
  const { home, away, scheduledStartAt: iso } = encounter;
  const score = official && encounter.score?.length ? encounter.score : null;
  const winner = official && encounter.winner ? encounter[encounter.winner] : null;
  return (
    <li {...applyStyles(bracketStyles.listRow)}>
      <div {...applyStyles(bracketStyles.listRowMeta)}>
        <BracketListTrigger
          node={node}
          stage={stage}
          label={t("portal.bracket.encounter", { order: encounter.order })}
        />
        <span
          {...applyStyles(
            typography.caption,
            bracketStyles.status,
            official && bracketStyles.statusOfficial,
            status === "awaiting_result" && bracketStyles.statusAwaiting,
          )}
        >
          <StatusIcon aria-hidden="true" {...applyStyles(bracketStyles.statusIcon)} />
          {publicBracketStatusLabel(status, t)}
        </span>
      </div>
      <div {...applyStyles(sharedStyles.matchup)}>
        <ListSide side={home} home />
        <ListSide side={away} />
        {status !== "bye" && (!official || score) ? <PortalMatchScore score={score} row /> : null}
      </div>
      {status === "bye" ? null : encounter.status === "scheduled" ? (
        <PortalRowClocks iso={iso} timeZone={timeZone} viewerZone={viewerZone} />
      ) : (
        <div {...applyStyles(bracketStyles.listRowMeta)}>
          {official ? (
            <Text look="caption" weight="semibold">
              {winner
                ? t("encounter.selection.history.winner", { team: bracketSideLabel(winner, t) })
                : t("portal.bracket.undecided")}
            </Text>
          ) : null}
          <Caption as="span">
            <time dateTime={iso}>{kickoffLabel(iso, timeZone, locale)}</time>
          </Caption>
        </div>
      )}
    </li>
  );
}

export function PublicBracketList({
  championName,
  stage,
  timeZone,
}: {
  readonly championName: string | null;
  readonly stage: PublicBracketStageLayout;
  readonly timeZone: string;
}) {
  const { t } = useI18n();
  const viewerZone = useKickoffZone(
    timeZone,
    stage.nodes.some(
      ({ encounter }) => encounter.status === "scheduled" && !isBracketBye(encounter),
    ),
  );
  return (
    <div {...applyStyles(bracketStyles.stack)}>
      <div {...applyStyles(bracketStyles.listGrid)}>
        {stage.columns.map((column, columnIndex) => {
          const nodes = stage.nodes.filter((node) => node.columnIndex === columnIndex);
          return (
            <section key={column.round.number} {...applyStyles(bracketStyles.listRound)}>
              <Heading as="h3">{t("portal.bracket.round", { round: column.round.number })}</Heading>
              <ul {...applyStyles(bracketStyles.listItems)}>
                {nodes.map((node) => (
                  <ListTie
                    stage={stage.kind}
                    key={node.id}
                    node={node}
                    timeZone={timeZone}
                    viewerZone={viewerZone}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <BracketChampion stage={stage} championName={championName} view="list" />
    </div>
  );
}
