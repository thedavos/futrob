import { MatchDigit } from "@/shared/presentation/match-score.tsx";
import { useState, useRef } from "react";
import trophy from "@/assets/trophy-cup.webp";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import {
  CalendarBlankIcon,
  CheckIcon,
  ArrowRightIcon,
  ClockIcon,
  HourglassIcon,
  MinusCircleIcon,
  ScalesIcon,
  SealCheckIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import { applyStyles, Caption, Heading, Text, typography, type Icon } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { EncounterLink } from "../encounter-link.tsx";
import { fixtureRoundLabel, fixtureSideLabel } from "../competition-fixture-labels.ts";
import {
  BRACKET_GEOMETRY,
  matchesTeam,
  type BracketNode,
  type BracketSideKey,
  type BracketWire,
} from "./bracket-model.ts";
import {
  bracketScoreSpoken,
  bracketStatusLabel,
  px,
  type Formatters,
  type Scope,
  type StageProps,
} from "./bracket-page-shared.ts";
import {
  bracketInitialRound,
  bracketNodeStatus,
  bracketSideScore,
  bracketWinner,
  type BracketNodeStatus,
  type BracketResult,
} from "./bracket-results.ts";
import { BRACKET_HEADINGS_HEIGHT, styles } from "./bracket-page.styles.ts";

const STATUS_ICON = {
  bye: MinusCircleIcon,
  pending: HourglassIcon,
  tie: ScalesIcon,
  scheduled: CalendarBlankIcon,
  awaiting_result: ClockIcon,
  official: SealCheckIcon,
} as const satisfies Record<BracketNodeStatus, Icon>;

export function BracketCanvas({
  championName,
  formatters,
  results,
  scope,
  stage,
  t,
  teamId,
}: StageProps & { readonly championName: string | null }) {
  const { nodeWidth } = BRACKET_GEOMETRY;
  const [choice, setChoice] = useState<string | null>(null);
  const roundButtons = useRef<HTMLDivElement>(null);
  const active = stage.columns.findIndex((col) => col.round.id === choice);
  const selected = active >= 0 ? active : bracketInitialRound(stage, results, teamId);
  const next = stage.columns[selected + 1];
  // With only a final or two semifinals, the trophy fits below the card.
  const short = stage.columns.length <= 2;
  const width = (value: number) => `${(value / stage.width) * 100}%`;
  const nodesById = new Map(stage.nodes.map((node) => [node.encounter.id, node]));
  return (
    <>
      <div
        ref={roundButtons}
        role="group"
        aria-label={t("bracket.roundPicker")}
        {...applyStyles(styles.rounds)}
      >
        {stage.columns.map(({ round }, index) => (
          <button
            type="button"
            key={round.id}
            aria-pressed={index === selected}
            aria-label={fixtureRoundLabel(round.name, t)}
            onClick={() => setChoice(round.id)}
            {...applyStyles(
              typography.label,
              styles.roundButton,
              index === selected && styles.currentRound,
            )}
          >
            {round.name.kind === "quarterfinal"
              ? t("bracket.quarters")
              : round.name.kind === "roundOf16"
                ? t("bracket.octavos")
                : fixtureRoundLabel(round.name, t)}
            <Caption as="span" className={index === selected ? styles.currentDate : undefined}>
              {formatters.day.format(new Date(round.scheduledStartAt))}
            </Caption>
          </button>
        ))}
      </div>
      <div
        {...applyStyles(
          styles.canvas,
          styles.canvasSize(
            px(stage.width),
            px(stage.height + BRACKET_HEADINGS_HEIGHT + (short ? 130 : 0)),
            px(stage.width * 1.6),
          ),
        )}
      >
        <svg
          aria-hidden="true"
          height={stage.height}
          viewBox={`0 0 ${stage.width} ${stage.height}`}
          width="100%"
          preserveAspectRatio="none"
          {...applyStyles(styles.wires, styles.at("0px", px(BRACKET_HEADINGS_HEIGHT)))}
        >
          {stage.wires.map((wire) => (
            <path
              key={wire.id}
              d={wire.path}
              vectorEffect="non-scaling-stroke"
              data-slot="bracket-wire"
              data-state={wire.state}
              {...applyStyles(...wireStyles(wire, nodesById, teamId))}
            />
          ))}
        </svg>
        {stage.columns.map((column, columnIndex) => {
          const headingId = `${stage.id}:column:${columnIndex}`;
          const nodes = stage.nodes
            .filter((node) => node.columnIndex === columnIndex)
            .sort((a, b) => a.y - b.y);
          return (
            <section
              key={column.round.id}
              aria-labelledby={headingId}
              {...applyStyles(columnIndex !== selected && styles.inactive)}
            >
              <div
                {...applyStyles(
                  styles.columnHeading,
                  styles.nodeWidth(width(nodeWidth)),
                  styles.at(width(column.x), "0px"),
                )}
              >
                <Heading as="h3" className={styles.roundHeading} id={headingId}>
                  {nodes[0]?.isFinal && <TrophyIcon aria-hidden size={15} />}
                  {fixtureRoundLabel(column.round.name, t)}
                </Heading>
                <Caption as="p">
                  <time dateTime={column.round.scheduledStartAt}>
                    {formatters.day.format(new Date(column.round.scheduledStartAt))}
                  </time>
                </Caption>
              </div>
              <ol {...applyStyles(styles.column)}>
                {nodes.map((node) => (
                  <li
                    key={node.encounter.id}
                    {...applyStyles(
                      styles.node,
                      styles.nodeWidth(width(nodeWidth)),
                      styles.at(width(node.x), px(node.y + BRACKET_HEADINGS_HEIGHT)),
                    )}
                  >
                    {node.isFinal && (
                      <div {...applyStyles(styles.champion, short && styles.shortChampion)}>
                        <img
                          src={trophy}
                          alt=""
                          data-outline="none"
                          {...applyStyles(styles.championIcon)}
                        />
                        <div {...applyStyles(styles.prize)}>
                          <Caption as="span">{t("bracket.champion.title")}</Caption>
                          <Text
                            as="span"
                            look="caption"
                            tone={championName ? "default" : "muted"}
                            truncate
                          >
                            {championName ?? t("bracket.champion.pending")}
                          </Text>
                        </div>
                      </div>
                    )}
                    <BracketCard
                      formatters={formatters}
                      node={node}
                      result={results?.get(node.encounter.id)}
                      scope={scope}
                      t={t}
                      teamId={teamId}
                    />
                    {node.isFinal && (
                      <span {...applyStyles(typography.caption, styles.finalDate)}>
                        <time dateTime={node.encounter.scheduledStartAt}>
                          {formatters.kickoff.format(new Date(node.encounter.scheduledStartAt))}
                        </time>
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
      {next && (
        <button
          type="button"
          {...applyStyles(typography.label, styles.nextRound)}
          onClick={() => {
            setChoice(next.round.id);
            roundButtons.current?.querySelectorAll("button")[selected + 1]?.focus();
          }}
        >
          {t("bracket.next", {
            round: fixtureRoundLabel(next.round.name, t).toLocaleLowerCase(t.locale),
          })}
          <ArrowRightIcon aria-hidden size={16} />
        </button>
      )}
    </>
  );
}

function wireStyles(
  wire: BracketWire,
  nodesById: ReadonlyMap<string, BracketNode>,
  teamId: string | null,
) {
  if (teamId) {
    const source = nodesById.get(wire.sourceId);
    const target = nodesById.get(wire.targetId);
    const followed =
      source !== undefined &&
      target !== undefined &&
      matchesTeam(source.encounter, teamId) &&
      matchesTeam(target.encounter, teamId);
    return [styles.wire, followed ? styles.wireFollowed : styles.wireQuiet];
  }
  const target = nodesById.get(wire.targetId)?.encounter[wire.side];
  return [
    styles.wire,
    wire.state === "pending" && styles.wirePending,
    target && "pendingTie" in target && target.pendingTie !== null && styles.wireTie,
  ];
}

function BracketCard({
  formatters,
  node,
  result,
  scope,
  t,
  teamId,
}: {
  readonly formatters: Formatters;
  readonly node: BracketNode;
  readonly result: BracketResult | undefined;
  readonly scope: Scope;
  readonly t: Translator;
  readonly teamId: string | null;
}) {
  const { encounter } = node;
  const dimmed = !matchesTeam(encounter, teamId);
  const home = fixtureSideLabel(encounter.home, t);
  const away = fixtureSideLabel(encounter.away, t);
  const kickoff = formatters.kickoff.format(new Date(encounter.scheduledStartAt));
  const status = bracketNodeStatus(encounter, result);
  const statusLabel = bracketStatusLabel(status, t);
  const winner = bracketWinner(node, result);
  const score = result?.score ?? null;
  const homeScore = bracketSideScore(score, "home");
  const awayScore = bracketSideScore(score, "away");
  const spokenScore = bracketScoreSpoken(score, t);
  const spokenStatus = spokenScore ? `${statusLabel}. ${spokenScore}` : statusLabel;
  const label = t("bracket.node.label", {
    round: fixtureRoundLabel(node.round.name, t),
    number: node.position,
    home,
    away,
    kickoff,
    status:
      encounter.officialMatchCount === 2
        ? `${t("bracket.twoLegs")}. ${spokenStatus}`
        : spokenStatus,
  });
  const StatusIcon = STATUS_ICON[status];
  const name = dimmed ? `${label} ${t("bracket.node.outsideFilter")}` : label;
  const state = [
    node.isFinal && styles.finalCard,
    status === "tie" && styles.tieCard,
    teamId !== null && !dimmed && styles.followedCard,
    dimmed && styles.cardDimmed,
  ];
  return (
    <EncounterLink
      {...scope}
      encounter={encounter}
      label={name}
      plainLabel={name}
      plainStyle={applyStyles(
        styles.card,
        styles.cardPlain,
        ...state,
        dimmed && styles.cardPlainDimmed,
      )}
      style={applyStyles(styles.card, ...state)}
    >
      <span {...applyStyles(styles.cardMeta, status === "tie" && styles.tieMeta)}>
        <Caption as="span">{t("bracket.node.number", { number: node.position })}</Caption>
        <span
          {...applyStyles(
            typography.caption,
            styles.status,
            status === "official" && styles.statusOfficial,
            (status === "awaiting_result" || status === "tie") && styles.statusAwaiting,
          )}
        >
          <StatusIcon aria-hidden="true" {...applyStyles(styles.statusIcon)} />
          {statusLabel}
        </span>
      </span>
      {(["home", "away"] as const).map((side) => (
        <SideRow
          key={side}
          label={side === "home" ? home : away}
          node={node}
          score={side === "home" ? homeScore : awayScore}
          side={side}
          teamId={teamId}
          winner={winner}
          t={t}
        />
      ))}
    </EncounterLink>
  );
}

function SideRow({
  label,
  node,
  score,
  side,
  teamId,
  winner,
  t,
}: {
  readonly t: Translator;
  readonly label: string;
  readonly node: BracketNode;
  readonly score: ReturnType<typeof bracketSideScore>;
  readonly side: BracketSideKey;
  readonly teamId: string | null;
  readonly winner: BracketSideKey | null;
}) {
  const slot = node.encounter[side];
  const known = slot.kind === "team" && slot.name !== null;
  const followed = slot.kind === "team" && slot.teamId === teamId;
  const out = winner !== null && winner !== side;
  return (
    <span {...applyStyles(styles.sideRow, followed && styles.sideRowFollowed)}>
      {known ? (
        <WorkspaceClubCrest imageUrl={null} name={label} className={styles.crest} />
      ) : (
        <span aria-hidden {...applyStyles(styles.unknown)}>
          {slot.kind === "bye" ? "–" : "?"}
        </span>
      )}
      <Text
        as="span"
        tone={out ? "tertiary" : known ? "default" : "muted"}
        truncate
        weight={followed || winner === side ? "bold" : known ? "semibold" : "medium"}
      >
        {"pendingTie" in slot && slot.pendingTie
          ? t("bracket.tie.slot")
          : slot.kind === "winner" && slot.from?.round.kind === "semifinal"
            ? t("bracket.semiWinner", { number: slot.from.order })
            : label}
      </Text>
      {/* Byes and unplayed Encounters keep the cell empty: no invented score. */}
      <span aria-hidden="true" {...applyStyles(styles.scoreCell, out && styles.scoreOut)}>
        {score?.legs ? <span {...applyStyles(styles.scoreLegs)}>({score.legs})</span> : null}
        {score ? (
          <MatchDigit side={side} lead={winner === side} bracket>
            {score.goals}
          </MatchDigit>
        ) : winner === side ? (
          <CheckIcon aria-hidden size={14} {...applyStyles(styles.scoreLeader)} />
        ) : null}
      </span>
    </span>
  );
}
