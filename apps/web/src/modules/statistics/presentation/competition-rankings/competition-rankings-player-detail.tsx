import { useId } from "react";
import type {
  GetCompetitionRankingsResponse,
  RankingKindDto,
  RankingRowDto,
} from "@futrob/api-contracts";
import { rankingPer90, rankingPlayerStandings, type RankingPlayerStanding } from "@futrob/sdk";
import { XIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Caption,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Heading,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  typography,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  formatRankingValue,
  isRankingAvailable,
  RANKING_KIND_COPY,
  rankingNamesOf,
  rankingPlayerName,
  rankingRowNamePending,
  type RankingFormatters,
  type RankingNamesState,
} from "./competition-rankings-view.ts";
import { styles } from "./competition-rankings-player-detail.styles.ts";
import { NotMeasured } from "../not-measured.tsx";
import type { RankingDetailHost } from "./competition-rankings-viewport.ts";

type DetailProps = {
  readonly data: GetCompetitionRankingsResponse;
  readonly formatters: RankingFormatters;
  readonly kind: RankingKindDto;
  readonly names: RankingNamesState;
  readonly selectedId: string | null;
  readonly t: Translator;
};

/**
 * Cross-ranking detail of the selected player: beside the table on wide desktops, in a
 * dialog on tablets and in a bottom sheet on phones. Closing an overlay clears the
 * selection; the aside also has a close button.
 */
export function RankingPlayerDetail({
  host,
  onClose,
  ...props
}: DetailProps & {
  readonly host: RankingDetailHost;
  readonly onClose: () => void;
}) {
  const player = selectedPlayer(props);
  switch (host) {
    case "aside":
      return player ? <DetailAside {...props} player={player} onClose={onClose} /> : null;
    case "dialog":
      return (
        <Dialog onOpenChange={(open) => (open ? undefined : onClose())} open={player !== null}>
          {player ? (
            <DialogContent
              className={styles.dialog}
              closeLabel={props.t("competition.rankings.detail.close")}
            >
              <DialogHeader>
                <DialogTitle>{player.name}</DialogTitle>
                <DialogDescription>{player.team}</DialogDescription>
              </DialogHeader>
              <DialogBody>
                <DetailBody {...props} player={player} />
              </DialogBody>
            </DialogContent>
          ) : null}
        </Dialog>
      );
    case "sheet":
      return (
        <Sheet onOpenChange={(open) => (open ? undefined : onClose())} open={player !== null}>
          {player ? (
            <SheetContent
              className={styles.sheet}
              closeLabel={props.t("competition.rankings.detail.close")}
              side="bottom"
            >
              <SheetHeader>
                <SheetTitle>{player.name}</SheetTitle>
                <SheetDescription>{player.team}</SheetDescription>
              </SheetHeader>
              <SheetBody>
                <DetailBody {...props} player={player} />
              </SheetBody>
            </SheetContent>
          ) : null}
        </Sheet>
      );
    default: {
      const exhaustive: never = host;
      return exhaustive;
    }
  }
}

type SelectedPlayer = {
  readonly id: string;
  readonly name: string;
  readonly team: string;
  /** Appearance figures, taken from the open kind when the player is ranked there. */
  readonly row: RankingRowDto;
  readonly standings: readonly RankingPlayerStanding[];
};

function selectedPlayer({ data, kind, names, selectedId, t }: DetailProps): SelectedPlayer | null {
  if (selectedId === null) return null;
  const standings = rankingPlayerStandings(data, selectedId);
  const ranked = standings.flatMap((standing) => (standing.status === "ranked" ? [standing] : []));
  const row = (ranked.find((standing) => standing.kind === kind) ?? ranked[0])?.row;
  if (!row) return null;
  const resolved = rankingNamesOf(names);
  return {
    id: selectedId,
    name: rankingRowNamePending(names, row)
      ? t("competition.rankings.names.loading")
      : (rankingPlayerName(resolved, row) ?? t("competition.rankings.player.unnamed")),
    team:
      row.teamId === null
        ? t("competition.rankings.team.none")
        : (resolved.teams.get(row.teamId) ?? t("competition.rankings.team.unnamed")),
    row,
    standings,
  };
}

function DetailAside(
  props: DetailProps & { readonly player: SelectedPlayer; readonly onClose: () => void },
) {
  const { player, t, onClose } = props;
  const headingId = useId();
  return (
    <aside aria-labelledby={headingId} {...applyStyles(styles.aside)}>
      <div {...applyStyles(styles.asideTitle)}>
        <div {...applyStyles(styles.asideHeader)}>
          <Heading as="h2" className={styles.name} id={headingId}>
            {player.name}
          </Heading>
          <Caption as="p">{player.team}</Caption>
        </div>
        <Button
          type="button"
          dense
          size="icon"
          variant="ghost"
          aria-label={t("competition.rankings.detail.close")}
          onClick={onClose}
        >
          <XIcon aria-hidden />
        </Button>
      </div>
      <DetailBody {...props} player={player} />
    </aside>
  );
}
function DetailBody({
  data,
  formatters,
  kind,
  player,
  t,
}: DetailProps & { readonly player: SelectedPlayer }) {
  const sectionId = useId();
  return (
    <div {...applyStyles(styles.body)}>
      <dl {...applyStyles(styles.facts)}>
        <div {...applyStyles(styles.fact)}>
          <dt {...applyStyles(typography.label, styles.factTerm)}>
            {t("competition.rankings.column.matchesTitle")}
          </dt>
          <dd {...applyStyles(styles.factValue)}>
            {formatters.integer.format(player.row.matchesPlayed)}
          </dd>
        </div>
        <div {...applyStyles(styles.fact)}>
          <dt {...applyStyles(typography.label, styles.factTerm)}>
            {t("competition.rankings.column.minutesTitle")}
          </dt>
          <dd {...applyStyles(styles.factValue)}>
            {formatters.minutes(player.row.minutes) ?? <NotMeasured t={t} />}
          </dd>
        </div>
      </dl>
      <section aria-labelledby={sectionId} {...applyStyles(styles.section)}>
        <h3 id={sectionId} {...applyStyles(typography.label, styles.sectionTitle)}>
          {t("competition.rankings.detail.rankings")}
        </h3>
        <ul {...applyStyles(styles.list)}>
          {player.standings.map((standing) => (
            <StandingItem
              available={isRankingAvailable(data, standing.kind)}
              current={standing.kind === kind}
              formatters={formatters}
              key={standing.kind}
              standing={standing}
              t={t}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

function StandingItem({
  available,
  current,
  formatters,
  standing,
  t,
}: {
  /** False when the competition does not record this figure. */
  readonly available: boolean;
  readonly current: boolean;
  readonly formatters: RankingFormatters;
  readonly standing: RankingPlayerStanding;
  readonly t: Translator;
}) {
  const copy = RANKING_KIND_COPY[standing.kind];
  const timed = standing.status === "ranked" && formatters.minutes(standing.row.minutes) !== null;
  const per90 = timed ? rankingPer90(standing.kind, standing.row) : null;
  return (
    <li
      aria-current={current ? "true" : undefined}
      data-ranking-standing={standing.kind}
      {...applyStyles(styles.item, current && styles.itemCurrent)}
    >
      {current ? <span aria-hidden {...applyStyles(styles.currentBar)} /> : null}
      <div {...applyStyles(styles.itemCopy)}>
        <span
          {...applyStyles(typography.body, styles.kindLabel, current && styles.kindLabelCurrent)}
        >
          {t(copy.tab)}
        </span>
        <Caption as="span">
          {standing.status === "ranked"
            ? t("competition.rankings.detail.position", {
                position: formatters.integer.format(standing.row.position),
                total: formatters.integer.format(standing.total),
              })
            : t(
                !available
                  ? "statistics.dataSource.notMeasured"
                  : standing.status === "unranked"
                    ? "competition.rankings.detail.unranked"
                    : "competition.rankings.detail.notComputed",
              )}
        </Caption>
      </div>
      <div {...applyStyles(styles.itemFigure)}>
        {standing.status === "ranked" ? (
          <>
            <span {...applyStyles(typography.body, styles.value)}>
              <span {...applyStyles(styles.valueMuted)}>{t(copy.metric)} </span>
              {formatRankingValue(standing.kind, standing.row.value, formatters)}
            </span>
            {per90 === null ? null : (
              <Caption as="span">
                {t("competition.rankings.detail.per90", { rate: formatters.rate.format(per90) })}
              </Caption>
            )}
          </>
        ) : (
          <span aria-hidden {...applyStyles(typography.body, styles.valueMuted)}>
            —
          </span>
        )}
      </div>
    </li>
  );
}
