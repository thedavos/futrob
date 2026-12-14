import type { Ref } from "react";
import { useHydrated } from "@tanstack/react-router";
import {
  ArrowsOutSimpleIcon,
  BookmarkSimpleIcon,
  CalendarBlankIcon,
  ClockIcon,
  HourglassIcon,
  MinusCircleIcon,
  SealCheckIcon,
} from "@phosphor-icons/react";
import {
  AdaptiveDialogTrigger,
  applyStyles,
  Caption,
  Heading,
  Text,
  typography,
  type Icon,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  PUBLIC_BRACKET_GEOMETRY,
  publicBracketMatchesTeam,
  publicBracketNodeStatus,
  publicBracketSideScore,
  publicBracketWinner,
  type PublicBracketNode,
  type PublicBracketNodeStatus,
  type PublicBracketSideKey,
  type PublicBracketStageLayout,
  type PublicBracketWire,
} from "./public-portal-bracket-model.ts";
import { bracketSideLabel, kickoffTimeOnly } from "./public-portal-model.ts";
import { BracketChampion } from "./public-portal-bracket-champion.tsx";
import {
  bracketRem,
  bracketPercent,
  bracketStyles,
  PUBLIC_BRACKET_HEADINGS_HEIGHT,
} from "./public-portal-bracket.styles.ts";

export const BRACKET_STATUS_ICON = {
  bye: MinusCircleIcon,
  pending: HourglassIcon,
  scheduled: CalendarBlankIcon,
  awaiting_result: ClockIcon,
  official: SealCheckIcon,
} as const satisfies Record<PublicBracketNodeStatus, Icon>;

export function publicBracketStatusLabel(status: PublicBracketNodeStatus, t: Translator): string {
  switch (status) {
    case "bye":
      return t("portal.bracket.side.bye");
    case "pending":
      return t("portal.bracket.side.pending");
    case "scheduled":
      return t("portal.encounter.status.scheduled");
    case "awaiting_result":
      return t("portal.encounter.status.awaiting_result");
    case "official":
      return t("portal.encounter.status.official");
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

export function bracketTieTriggerProps(
  node: PublicBracketNode,
  stage: PublicBracketStageLayout["kind"],
  t: Translator,
  view: "canvas" | "list" = "canvas",
) {
  const { round, encounter } = node;
  const home = bracketSideLabel(encounter.home, t);
  const away = bracketSideLabel(encounter.away, t);
  return {
    payload: { stage, id: node.id },
    "aria-label":
      view === "list"
        ? [
            t("portal.bracket.round", { round: round.number }),
            t("portal.bracket.encounter", { order: encounter.order }),
            home,
            away,
          ].join(" · ")
        : t("portal.bracket.openTie", { round: round.number, order: encounter.order, home, away }),
  };
}

function wireStyles(
  wire: PublicBracketWire,
  nodesById: ReadonlyMap<string, PublicBracketNode>,
  teamName: string | null,
) {
  if (teamName) {
    const source = nodesById.get(wire.sourceId);
    const target = nodesById.get(wire.targetId);
    const followed =
      source !== undefined &&
      target !== undefined &&
      publicBracketMatchesTeam(source.encounter, teamName) &&
      publicBracketMatchesTeam(target.encounter, teamName);
    return [bracketStyles.wire, followed ? bracketStyles.wireFollowed : bracketStyles.wireQuiet];
  }
  return [bracketStyles.wire, wire.state === "pending" && bracketStyles.wirePending];
}

function PublicBracketSideRow({
  node,
  side,
  t,
  teamName,
  winner,
}: {
  readonly node: PublicBracketNode;
  readonly side: PublicBracketSideKey;
  readonly t: Translator;
  readonly teamName: string | null;
  readonly winner: PublicBracketSideKey | null;
}) {
  const slot = node.encounter[side];
  if (slot.kind === "bye") return null;
  const label = bracketSideLabel(slot, t);
  const score =
    node.encounter.status === "official" ? publicBracketSideScore(node.encounter, side) : null;
  const known = slot.kind === "team";
  const followed = known && slot.name === teamName;
  const out = winner !== null && winner !== side;

  return (
    <span {...applyStyles(bracketStyles.sideRow, followed && bracketStyles.sideRowFollowed)}>
      {followed ? (
        <BookmarkSimpleIcon
          aria-hidden="true"
          size={16}
          weight="fill"
          {...applyStyles(bracketStyles.followIcon)}
        />
      ) : null}
      <Text
        as="span"
        tone={out && !followed ? "tertiary" : known ? "default" : "muted"}
        truncate
        weight={followed || winner === side ? "bold" : known ? "semibold" : "medium"}
      >
        {label}
      </Text>
      {score ? (
        <span {...applyStyles(bracketStyles.scoreCell, out && bracketStyles.scoreOut)}>
          {score.legs ? (
            <span {...applyStyles(bracketStyles.scoreLegs)}>({score.legs})</span>
          ) : (
            <span {...applyStyles(winner === side && bracketStyles.scoreLeader)}>
              {score.goals}
            </span>
          )}
        </span>
      ) : null}
    </span>
  );
}

export function PublicBracketCanvas({
  championName,
  dayFormat,
  featured,
  locale,
  stage,
  t,
  teamName,
  timeZone,
}: {
  readonly championName: string | null;
  readonly dayFormat: Intl.DateTimeFormat;
  readonly featured?: { readonly node: PublicBracketNode; readonly ref: Ref<HTMLButtonElement> };
  readonly locale: string;
  readonly stage: PublicBracketStageLayout;
  readonly t: Translator;
  readonly teamName: string | null;
  readonly timeZone: string;
}) {
  const hydrated = useHydrated();
  const { nodeWidth } = PUBLIC_BRACKET_GEOMETRY;
  const nodesById = new Map(stage.nodes.map((node) => [node.id, node]));

  return (
    <div
      {...applyStyles(
        bracketStyles.canvas,
        bracketStyles.canvasSize(
          `calc(min(${bracketRem(nodeWidth)}, 100cqi) * ${stage.width / nodeWidth})`,
          bracketRem(stage.height + PUBLIC_BRACKET_HEADINGS_HEIGHT),
        ),
      )}
    >
      <svg
        aria-hidden="true"
        height={bracketRem(stage.height)}
        preserveAspectRatio="none"
        viewBox={`0 0 ${stage.width} ${stage.height}`}
        width="100%"
        {...applyStyles(
          bracketStyles.wires,
          bracketStyles.at("0px", bracketRem(PUBLIC_BRACKET_HEADINGS_HEIGHT)),
        )}
      >
        {stage.wires.map((wire) => (
          <path
            d={wire.path}
            key={wire.id}
            {...applyStyles(...wireStyles(wire, nodesById, teamName))}
          />
        ))}
        {stage.champion ? (
          <path
            d={stage.champion.path}
            {...applyStyles(
              bracketStyles.wire,
              !championName && bracketStyles.wirePending,
              teamName !== null && championName === teamName && bracketStyles.wireFollowed,
            )}
          />
        ) : null}
      </svg>

      {stage.columns.map((column, columnIndex) => {
        const headingId = `public-bracket-${stage.kind}-${column.round.number}`;
        const nodes = stage.nodes.filter((node) => node.columnIndex === columnIndex);
        return (
          <section aria-labelledby={headingId} key={column.round.number}>
            <div
              {...applyStyles(
                bracketStyles.columnHeading,
                bracketStyles.nodeWidth(bracketPercent(nodeWidth, stage.width)),
                bracketStyles.at(bracketPercent(column.x, stage.width), "0px"),
              )}
            >
              <Heading as="h3" id={headingId}>
                {t("portal.bracket.round", { round: column.round.number })}
              </Heading>
              <Caption as="p">
                <time dateTime={column.round.scheduledStartAt}>
                  {dayFormat.format(new Date(column.round.scheduledStartAt))}
                </time>
              </Caption>
            </div>
            <ol {...applyStyles(bracketStyles.column)}>
              {nodes.map((node) => {
                const dimmed = !publicBracketMatchesTeam(node.encounter, teamName);
                const status = publicBracketNodeStatus(node.encounter);
                const StatusIcon = BRACKET_STATUS_ICON[status];
                const winner = publicBracketWinner(node);
                return (
                  <li
                    key={node.id}
                    {...applyStyles(
                      bracketStyles.node,
                      bracketStyles.nodeWidth(bracketPercent(nodeWidth, stage.width)),
                      bracketStyles.at(
                        bracketPercent(node.x, stage.width),
                        bracketRem(node.y + PUBLIC_BRACKET_HEADINGS_HEIGHT),
                      ),
                    )}
                  >
                    <article
                      {...applyStyles(
                        bracketStyles.card,
                        hydrated && bracketStyles.interactiveCard,
                        status === "bye" && bracketStyles.byeCard,
                        dimmed && bracketStyles.cardDimmed,
                      )}
                    >
                      <span {...applyStyles(bracketStyles.cardMeta)}>
                        <Caption as="span">
                          {t("portal.bracket.encounter", { order: node.encounter.order })}
                          {node.encounter.officialMatchCount === 2 ? (
                            <span {...applyStyles(bracketStyles.legCount)}>
                              {" "}
                              · {t("bracket.twoLegs")}
                            </span>
                          ) : null}
                        </Caption>
                        <span {...applyStyles(hydrated && bracketStyles.cardDate)}>
                          {status !== "bye" ? (
                            <Caption as="span">
                              <time dateTime={node.encounter.scheduledStartAt}>
                                {dayFormat.format(new Date(node.encounter.scheduledStartAt))}
                              </time>
                            </Caption>
                          ) : null}
                          {hydrated ? (
                            <AdaptiveDialogTrigger
                              ref={featured?.node === node ? featured.ref : undefined}
                              data-round={column.round.number}
                              data-followed={teamName && !dimmed ? true : undefined}
                              {...bracketTieTriggerProps(node, stage.kind, t)}
                              {...applyStyles(bracketStyles.openTie)}
                            >
                              <ArrowsOutSimpleIcon size={15} aria-hidden="true" />
                            </AdaptiveDialogTrigger>
                          ) : null}
                        </span>
                      </span>
                      <PublicBracketSideRow
                        node={node}
                        side="home"
                        t={t}
                        teamName={teamName}
                        winner={winner}
                      />
                      <PublicBracketSideRow
                        node={node}
                        side="away"
                        t={t}
                        teamName={teamName}
                        winner={winner}
                      />
                      <span {...applyStyles(bracketStyles.cardFooter)}>
                        <span
                          {...applyStyles(
                            typography.caption,
                            bracketStyles.status,
                            status === "official" && bracketStyles.statusOfficial,
                            status === "awaiting_result" && bracketStyles.statusAwaiting,
                          )}
                        >
                          <StatusIcon
                            aria-hidden="true"
                            {...applyStyles(bracketStyles.statusIcon)}
                          />
                          <span {...applyStyles(bracketStyles.statusLabel)}>
                            {publicBracketStatusLabel(status, t)}
                          </span>
                        </span>
                        {status !== "bye" ? (
                          <Caption as="span" className={bracketStyles.kickoff}>
                            <time dateTime={node.encounter.scheduledStartAt}>
                              {kickoffTimeOnly(node.encounter.scheduledStartAt, timeZone, locale)}
                            </time>
                          </Caption>
                        ) : null}
                      </span>
                    </article>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      <BracketChampion stage={stage} championName={championName} view="canvas" />
    </div>
  );
}
