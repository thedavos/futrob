import { useRef, useState, type ReactNode } from "react";
import { ArrowLeftIcon, CaretRightIcon, TrophyIcon } from "@phosphor-icons/react";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogClose,
  AdaptiveDialogContent,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogDescription,
  applyStyles,
  Caption,
  Text,
  typography,
  vis,
} from "@futrob/ui";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { BRACKET_STATUS_ICON, publicBracketStatusLabel } from "./public-portal-bracket-canvas.tsx";
import { isConfirmedBracketFinal } from "./public-portal-bracket-champion.tsx";
import { BracketSide, MatchScores, TournamentTime } from "./public-portal-bracket-match.tsx";
import {
  publicBracketNodeStatus,
  type PublicBracketNode,
  type PublicBracketSideKey,
  type PublicBracketStageLayout,
} from "./public-portal-bracket-model.ts";
import { bracketSideLabel, portalCalendarSearchSchema } from "./public-portal-model.ts";
import { PortalKickoffComparison } from "./public-portal-shared.tsx";
import { PortalMatchScore } from "./public-portal-matchup.tsx";
import { matchStyles as styles } from "./public-portal-bracket-match.styles.ts";

type TieAction = PublicBracketSideKey | "next";
type TieStep = { readonly from: string; readonly to: string; readonly action: TieAction };

function assignedNextTie(node: PublicBracketNode, stage: PublicBracketStageLayout, team: string) {
  // A winner placeholder or a repeated club alone cannot confirm an assignment.
  const links = stage.wires.filter((wire) => wire.sourceId === node.id);
  const [link] = links;
  if (links.length !== 1 || link?.state !== "advanced") return null;
  const target = stage.nodes.find((item) => item.id === link.targetId);
  const assigned = target?.encounter[link.side];
  return assigned?.kind === "team" && assigned.name === team ? target : null;
}

function TiePreview({ node, next }: { readonly node: PublicBracketNode; readonly next: boolean }) {
  const { t } = useI18n();
  const { home, away, order } = node.encounter;
  const sides = [home, away].filter((side) => side.kind !== "bye");
  const round = t("portal.bracket.round", { round: node.round.number });
  const matchup =
    home.kind === "bye" || away.kind === "bye"
      ? `${bracketSideLabel(home.kind === "bye" ? away : home, t)} · ${t("portal.bracket.side.bye")}`
      : t("bracket.list.matchup", {
          home: bracketSideLabel(home, t),
          away: bracketSideLabel(away, t),
        });
  return (
    <>
      {!next ? <span {...applyStyles(vis.srOnly)}>{t("portal.bracket.viewSource")}</span> : null}
      <span aria-hidden="true" {...applyStyles(styles.sourceCrests)}>
        {sides.map((side, index) =>
          side.kind === "team" ? (
            <ClubCrestAvatar
              key={index}
              name={side.name}
              imageUrl={null}
              className={styles.sourceCrest}
            />
          ) : (
            <span key={index} {...applyStyles(styles.sourceCrest)}>
              {"rank" in side ? side.rank : "?"}
            </span>
          ),
        )}
      </span>
      <span {...applyStyles(styles.sourceText)}>
        <span {...applyStyles(typography.caption, styles.sourceAction)}>
          {next
            ? `${t("portal.bracket.nextTie")} · ${round}`
            : `${round} · ${t("portal.bracket.encounter", { order })}`}
        </span>
        <span {...applyStyles(typography.body, styles.sourceMatchup)}>{matchup}</span>
      </span>
      <CaretRightIcon aria-hidden="true" size={16} {...applyStyles(styles.icon)} />
    </>
  );
}

function TieDetails({
  championName,
  initial,
  stage,
  timeZone,
  teamName,
  onFollow,
}: {
  readonly championName: string | null;
  readonly initial: PublicBracketNode;
  readonly stage: PublicBracketStageLayout;
  readonly timeZone: string;
  readonly teamName: string | null;
  readonly onFollow: (team: string) => void;
}) {
  const { t } = useI18n();
  const [trail, setTrail] = useState<readonly TieStep[]>([]);
  const focusNext = useRef<TieAction | "back" | null>(null);
  const last = trail.at(-1);
  const node = last ? (stage.nodes.find((item) => item.id === last.to) ?? initial) : initial;
  const parent = last && stage.nodes.find((item) => item.id === last.from);
  const { encounter, round } = node;
  const { home, away, scheduledStartAt: iso } = encounter;
  const status = publicBracketNodeStatus(encounter);
  const StatusIcon = BRACKET_STATUS_ICON[status];
  const official = status === "official";
  const winner = official && encounter.winner ? encounter[encounter.winner] : null;
  const byeSide = home.kind === "bye" ? away : away.kind === "bye" ? home : null;
  const advancing = byeSide ?? winner;
  const confirmedChampion = isConfirmedBracketFinal(node, championName);
  const next = advancing?.kind === "team" ? assignedNextTie(node, stage, advancing.name) : null;
  const clubs = [home, away].flatMap((side) => {
    if (side.kind !== "team" || side.name === teamName) return [];
    const { team } = portalCalendarSearchSchema.parse({ team: side.name });
    return team ? [team] : [];
  });

  function restoreFocus(target: TieAction | "back", button: HTMLButtonElement | null) {
    if (button && focusNext.current === target) {
      focusNext.current = null;
      button.focus();
    }
  }

  function renderPreview(target: PublicBracketNode, action: TieAction) {
    return (
      <button
        type="button"
        ref={(button) => restoreFocus(action, button)}
        onClick={() => {
          focusNext.current = "back";
          setTrail([...trail, { from: node.id, to: target.id, action }]);
        }}
        {...applyStyles(styles.source)}
      >
        <TiePreview node={target} next={action === "next"} />
      </button>
    );
  }

  function renderSource(side: PublicBracketSideKey) {
    const slot = encounter[side];
    // Only pending wires represent explicit winner references to earlier rounds.
    const source =
      slot.kind === "winner" &&
      stage.wires.find(
        (wire) => wire.targetId === node.id && wire.side === side && wire.state === "pending",
      );
    if (!source) return null;
    const earlier = stage.nodes.find((item) => item.id === source.sourceId);
    return earlier ? renderPreview(earlier, side) : null;
  }

  const homeSource = renderSource("home");
  const awaySource = renderSource("away");
  const singleOpponent =
    (homeSource && away.kind === "team") || (awaySource && home.kind === "team");
  return (
    <>
      <AdaptiveDialogHeader>
        {parent && last ? (
          <button
            type="button"
            ref={(button) => restoreFocus("back", button)}
            onClick={() => {
              focusNext.current = last.action;
              setTrail(trail.slice(0, -1));
            }}
            {...applyStyles(typography.label, styles.back)}
          >
            <ArrowLeftIcon aria-hidden="true" size={16} />
            {t("portal.bracket.returnToTie", {
              round: parent.round.number,
              order: parent.encounter.order,
            })}
          </button>
        ) : null}
        <AdaptiveDialogTitle aria-live="polite" aria-atomic="true">
          {t("portal.bracket.round", { round: round.number })} ·{" "}
          {t("portal.bracket.encounter", { order: encounter.order })}
        </AdaptiveDialogTitle>
        <AdaptiveDialogDescription className={styles.status}>
          <StatusIcon
            aria-hidden="true"
            size={16}
            {...applyStyles(styles.icon, official && styles.official)}
          />
          {status === "pending" && singleOpponent
            ? t("bracket.status.pending")
            : publicBracketStatusLabel(status, t)}
          {status !== "bye" && encounter.officialMatchCount === 2
            ? ` · ${t("bracket.twoLegs")}`
            : null}
        </AdaptiveDialogDescription>
      </AdaptiveDialogHeader>
      <AdaptiveDialogBody key={node.id} className={styles.detailBody}>
        {byeSide ? (
          <BracketSide stacked side={byeSide} />
        ) : (
          <>
            <div {...applyStyles(styles.detailMatchup)}>
              <BracketSide stacked side={home} compactWinner={!!singleOpponent} />
              {official && encounter.score?.length ? (
                <MatchScores stacked scores={encounter.score} />
              ) : (
                <PortalMatchScore score={null} />
              )}
              <BracketSide stacked side={away} compactWinner={!!singleOpponent} />
            </div>
            {encounter.status === "scheduled" ? (
              <PortalKickoffComparison iso={iso} timeZone={timeZone} />
            ) : (
              <div {...applyStyles(styles.outcome)}>
                {official ? (
                  <Text align="center" weight="semibold">
                    {confirmedChampion ? (
                      <>
                        <span {...applyStyles(styles.championLabel)}>
                          <TrophyIcon aria-hidden="true" size={18} />
                          {t("bracket.champion.title")}
                        </span>
                        {" · "}
                        {championName}
                      </>
                    ) : winner ? (
                      t("encounter.selection.history.winner", { team: bracketSideLabel(winner, t) })
                    ) : (
                      t("portal.bracket.undecided")
                    )}
                  </Text>
                ) : null}
                <Caption as="span">
                  <TournamentTime iso={iso} timeZone={timeZone} />
                </Caption>
              </div>
            )}
            {homeSource}
            {awaySource}
          </>
        )}
        {next ? renderPreview(next, "next") : null}
        {clubs.length ? (
          <div {...applyStyles(styles.followList)}>
            {clubs.map((team) => (
              <AdaptiveDialogClose
                key={team}
                {...applyStyles(typography.label, styles.follow)}
                onClick={() => onFollow(team)}
              >
                {t("portal.bracket.follow", { team })}
                <CaretRightIcon aria-hidden="true" size={16} />
              </AdaptiveDialogClose>
            ))}
          </div>
        ) : null}
      </AdaptiveDialogBody>
    </>
  );
}

export function BracketDetails({
  championName,
  children,
  stages,
  timeZone,
  teamName,
  onFollow,
}: {
  readonly championName: string | null;
  readonly children: ReactNode;
  readonly stages: readonly PublicBracketStageLayout[];
  readonly timeZone: string;
  readonly teamName: string | null;
  readonly onFollow: (team: string) => void;
}) {
  const { t } = useI18n();
  const follow = useRef<string | null>(null);
  return (
    <AdaptiveDialog<{ stage: PublicBracketStageLayout["kind"]; id: string }>
      onOpenChangeComplete={(open) => {
        // Let the dialog restore the trigger before moving focus to the team filter.
        if (!open && follow.current) {
          onFollow(follow.current);
          follow.current = null;
        }
      }}
    >
      {({ payload }) => {
        const stage = stages.find((item) => item.kind === payload?.stage);
        const node = stage?.nodes.find((item) => item.id === payload?.id);
        return (
          <>
            {children}
            {stage && node ? (
              <AdaptiveDialogContent closeLabel={t("common.close")}>
                <TieDetails
                  key={`${stage.kind}-${node.id}`}
                  championName={stage === stages.at(-1) ? championName : null}
                  initial={node}
                  stage={stage}
                  timeZone={timeZone}
                  teamName={teamName}
                  onFollow={(team) => {
                    follow.current = team;
                  }}
                />
              </AdaptiveDialogContent>
            ) : null}
          </>
        );
      }}
    </AdaptiveDialog>
  );
}
