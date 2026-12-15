import { useId } from "react";
import type { PublicRankingKindDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Caption,
  Skeleton,
  type StyleXStyles,
  Table,
  TableBody,
  TableCell,
  TableRow,
  typography,
  vis,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PORTAL_RANKING_KINDS, rankingUsesPerMatchRate } from "./public-portal-model.ts";
import { PortalRankingsHeader } from "./public-portal-rankings-header.tsx";
import { rankingsStyles } from "./public-portal-rankings.styles.ts";
import { boneStyles } from "./public-portal-skeleton.styles.ts";
import { PortalStandingsHeader, standingsDetailFields } from "./public-portal-standings-header.tsx";
import { standingsStyles } from "./public-portal-standings.styles.ts";
import { styles } from "./public-portal.styles.ts";

const KPI_CARDS = [0, 1, 2, 3] as const;
const TABLE_ROWS = [0, 1, 2, 3, 4, 5] as const;

function KpiBones() {
  return (
    <div aria-hidden="true" {...applyStyles(standingsStyles.kpiGrid)}>
      {KPI_CARDS.map((index) => (
        <Skeleton key={index} {...applyStyles(boneStyles.kpiCard)} />
      ))}
    </div>
  );
}

function FigureBone({ className }: { readonly className?: StyleXStyles }) {
  return (
    <TableCell align="end" className={[styles.tableCellBone, className]}>
      <Skeleton {...applyStyles(styles.figureBone)} />
    </TableCell>
  );
}

export function StandingsBones() {
  const { t } = useI18n();
  const headingId = useId();
  return (
    <div {...applyStyles(standingsStyles.stack)}>
      <div {...applyStyles(standingsStyles.kpiSection)}>
        <KpiBones />
      </div>
      <section aria-labelledby={headingId} {...applyStyles(styles.section)}>
        <h2 id={headingId} {...applyStyles(vis.srOnly)}>
          {t("standings.table.label")}
        </h2>
        <Table
          containerClassName={styles.tableSkeleton}
          containerLabelledBy={headingId}
          containerTabIndex={-1}
        >
          <PortalStandingsHeader />
          <TableBody>
            {TABLE_ROWS.map((index) => (
              <TableRow key={index}>
                <TableCell className={[styles.tableCellBone, standingsStyles.positionCell]}>
                  <Skeleton {...applyStyles(styles.positionBone)} />
                </TableCell>
                <TableCell className={[styles.tableCellBone, standingsStyles.teamCell]}>
                  <Skeleton {...applyStyles(styles.teamNameBone)} />
                </TableCell>
                <FigureBone className={standingsStyles.figure} />
                {standingsDetailFields.map((figure) => (
                  <FigureBone className={standingsStyles.secondaryCol} key={figure} />
                ))}
                <FigureBone className={standingsStyles.figure} />
                <TableCell className={[styles.tableCellBone, standingsStyles.formCol]}>
                  <Skeleton {...applyStyles(styles.teamNameBone)} />
                </TableCell>
                <FigureBone className={standingsStyles.figure} />
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Caption as="p">{t("portal.standings.caption")}</Caption>
      </section>
    </div>
  );
}

export function RankingsBones({ rankingKind }: { readonly rankingKind: PublicRankingKindDto }) {
  const { t } = useI18n();
  const headingId = useId();
  const cell = applyStyles(styles.tableCellBone);
  const usesRate = rankingUsesPerMatchRate(rankingKind);
  return (
    <section aria-labelledby={headingId} {...applyStyles(rankingsStyles.stack)}>
      <h2 id={headingId} {...applyStyles(vis.srOnly)}>
        {t(`competition.rankings.table.${rankingKind}`)}
      </h2>
      <nav aria-label={t("portal.rankings.kinds")} {...applyStyles(rankingsStyles.kindsWrap)}>
        <ul {...applyStyles(rankingsStyles.kinds)}>
          {PORTAL_RANKING_KINDS.map((kind) => (
            <li key={kind}>
              <span
                {...applyStyles(
                  typography.label,
                  rankingsStyles.kind,
                  kind === rankingKind && rankingsStyles.kindActive,
                )}
              >
                {t(`competition.rankings.kind.${kind}`)}
              </span>
            </li>
          ))}
        </ul>
      </nav>
      <Caption as="p">{t(`competition.rankings.criterion.${rankingKind}`)}</Caption>
      <Skeleton {...applyStyles(rankingsStyles.leaderBone, rankingsStyles.mobileOnly)} />
      <div {...applyStyles(rankingsStyles.toolbar)}>
        <div {...applyStyles(rankingsStyles.search)}>
          <Skeleton {...applyStyles(rankingsStyles.filterBone)} />
        </div>
        <span aria-hidden="true" {...applyStyles(typography.heading, rankingsStyles.kindTitle)}>
          {t(`competition.rankings.kind.${rankingKind}`)}
        </span>
      </div>
      <Table
        containerClassName={styles.tableSkeleton}
        containerLabelledBy={headingId}
        containerTabIndex={-1}
        dense
      >
        <PortalRankingsHeader kind={rankingKind} />
        <TableBody>
          {TABLE_ROWS.map((index) => (
            <TableRow
              key={index}
              className={[rankingsStyles.row, index === 0 && rankingsStyles.leaderRow]}
            >
              <TableCell className={cell.className} style={cell.style}>
                <Skeleton {...applyStyles(styles.positionBone)} />
              </TableCell>
              <TableCell className={cell.className} style={cell.style}>
                <Skeleton {...applyStyles(styles.playerBone)} />
              </TableCell>
              <TableCell className={[styles.tableCellBone, rankingsStyles.teamColumn]}>
                <Skeleton {...applyStyles(styles.teamNameBone)} />
              </TableCell>
              <FigureBone />
              {usesRate ? <FigureBone className={styles.wideOnly} /> : null}
              <FigureBone />
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
