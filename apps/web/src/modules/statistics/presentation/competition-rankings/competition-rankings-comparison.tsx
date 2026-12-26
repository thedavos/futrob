import { useState } from "react";
import type {
  GetCompetitionRankingsResponse,
  RankingKindDto,
  RankingRowDto,
} from "@futrob/api-contracts";
import { rankingPlayerStandings } from "@futrob/sdk";
import { applyStyles, typography } from "@futrob/ui";
import { ArrowsLeftRightIcon } from "@phosphor-icons/react";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  formatRankingValue,
  isRankingAvailable,
  rankingNamesOf,
  rankingPlayerName,
  rankingRowNamePending,
  RANKING_KIND_COPY,
  selectRankingSnapshot,
  type RankingFormatters,
  type RankingNamesState,
} from "./competition-rankings-view.ts";
import { styles } from "../ranking-comparison.styles.ts";
import { ComparisonMetric, ComparisonPicker } from "../ranking-comparison.tsx";

type Slot = "A" | "B";
const opposite = (slot: Slot) => (slot === "A" ? "B" : "A");
type Pair = Record<Slot, string>;

export function useRankingComparison(data: GetCompetitionRankingsResponse, kind: RankingKindDto) {
  const [picked, setPicked] = useState<Pair | null>(null);
  const [target, setTarget] = useState<Slot>("B");
  // Take the open ranking first, including its team context. Keep only IDs between refreshes.
  const players = new Map<string, RankingRowDto>();
  for (const row of selectRankingSnapshot(data, kind)?.rows ?? []) {
    players.set(row.playerProfileId, row);
  }
  for (const snapshot of data.rankings) {
    for (const row of snapshot.rows) {
      if (!players.has(row.playerProfileId)) players.set(row.playerProfileId, row);
    }
  }
  const [first, second] = players.keys();
  if (!first || !second) return null;
  const pair =
    picked && players.has(picked.A) && players.has(picked.B) ? picked : { A: first, B: second };
  function choose(slot: Slot, id: string) {
    setPicked(id === pair[opposite(slot)] ? { A: pair.B, B: pair.A } : { ...pair, [slot]: id });
    setTarget(opposite(slot));
  }
  return { players, pair, target, setTarget, choose };
}

export type RankingComparisonControls = ReturnType<typeof useRankingComparison>;
type Comparison = NonNullable<RankingComparisonControls>;

export function RankingComparison({
  data,
  comparison,
  kind,
  names,
  t,
  formatters,
}: {
  readonly data: GetCompetitionRankingsResponse;
  readonly comparison: Comparison;
  readonly kind: RankingKindDto;
  readonly names: RankingNamesState;
  readonly t: Translator;
  readonly formatters: RankingFormatters;
}) {
  const { pair, target, setTarget } = comparison;
  const left = rankingPlayerStandings(data, pair.A);
  const right = rankingPlayerStandings(data, pair.B);
  const metrics = left.flatMap((entry) => {
    const other = right.find((item) => item.kind === entry.kind);
    const a = entry.status === "ranked" ? entry.row.value : null;
    const b = other?.status === "ranked" ? other.row.value : null;
    if (!isRankingAvailable(data, entry.kind)) return [];
    return a === null && b === null && entry.kind !== kind ? [] : [{ key: entry.kind, a, b }];
  });
  return (
    <section {...applyStyles(styles.panel)} aria-label={t("competition.rankings.compare")}>
      <div {...applyStyles(styles.head)}>
        <PlayerPicker slot="A" comparison={comparison} names={names} t={t} />
        <span aria-hidden="true" {...applyStyles(typography.caption, styles.vs)}>
          VS
        </span>
        <PlayerPicker slot="B" comparison={comparison} names={names} t={t} />
      </div>
      <div {...applyStyles(styles.metrics)}>
        {metrics.map(({ key, a, b }) => {
          const max = Math.max(a ?? 0, b ?? 0);
          const value = (n: number | null) =>
            n === null ? "—" : formatRankingValue(key, n, formatters);
          return (
            <ComparisonMetric
              key={key}
              left={a}
              right={b}
              max={max}
              format={value}
              active={key === kind}
              label={t(RANKING_KIND_COPY[key].metric)}
            />
          );
        })}
      </div>
      {metrics.some((m) => m.a === null || m.b === null) ? (
        <span {...applyStyles(typography.caption, styles.note)}>
          — {t("competition.rankings.missing")}
        </span>
      ) : null}
      {comparison.players.size > 2 ? (
        <div {...applyStyles(typography.caption, styles.footer)}>
          <span aria-live="polite" {...applyStyles(styles.hint)}>
            <ArrowsLeftRightIcon size={14} aria-hidden />
            {t("competition.rankings.nextSlot", { slot: target })}
          </span>
          <button
            type="button"
            {...applyStyles(styles.swap)}
            onClick={() => setTarget(opposite(target))}
          >
            {t("competition.rankings.switch", { slot: opposite(target) })}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function PlayerPicker({
  comparison,
  slot,
  names,
  t,
}: {
  readonly comparison: Comparison;
  readonly slot: Slot;
  readonly names: RankingNamesState;
  readonly t: Translator;
}) {
  const { players, pair, choose } = comparison;
  const resolved = rankingNamesOf(names);
  const label = (row: RankingRowDto) =>
    rankingRowNamePending(names, row)
      ? t("competition.rankings.names.loading")
      : (rankingPlayerName(resolved, row) ?? t("competition.rankings.player.unnamed"));
  const club = (row: RankingRowDto) => (row.teamId ? resolved.teams.get(row.teamId) : undefined);
  const current = players.get(pair[slot])!;
  const player = label(current);
  const team = club(current);
  return (
    <ComparisonPicker
      slot={slot}
      name={player}
      crest={team}
      caption={team}
      label={t("competition.rankings.select", { slot, player })}
      optionCount={players.size - 1}
      options={() =>
        [...players].flatMap(([id, row]) =>
          id === pair[slot]
            ? []
            : [{ id, label: [label(row), club(row)].filter(Boolean).join(" · ") }],
        )
      }
      onChoose={(id) => choose(slot, id)}
    />
  );
}
