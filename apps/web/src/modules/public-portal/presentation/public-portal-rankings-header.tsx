import type { PublicRankingKindDto } from "@futrob/api-contracts";
import { applyStyles, TableHead, TableHeader, TableRow } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { rankingUsesPerMatchRate } from "./public-portal-model.ts";
import { rankingsStyles } from "./public-portal-rankings.styles.ts";

function Abbr({ full, short }: { readonly full: string; readonly short: string }) {
  return (
    <abbr title={full} {...applyStyles(rankingsStyles.abbr)}>
      {short}
    </abbr>
  );
}

export function PortalRankingsHeader({ kind }: { readonly kind: PublicRankingKindDto }) {
  const { t } = useI18n();
  const usesRate = rankingUsesPerMatchRate(kind);
  return (
    <TableHeader>
      <TableRow>
        <TableHead className={rankingsStyles.positionColumn} scope="col">
          <Abbr full={t("standings.col.position.full")} short={t("standings.col.position")} />
        </TableHead>
        <TableHead className={rankingsStyles.playerColumn} scope="col">
          {t("portal.rankings.col.player")}
        </TableHead>
        <TableHead className={rankingsStyles.teamColumn} scope="col">
          {t("portal.rankings.col.team")}
        </TableHead>
        <TableHead align="end" scope="col">
          <Abbr
            full={t("portal.rankings.col.matches.full")}
            short={t("portal.rankings.col.matches")}
          />
        </TableHead>
        {usesRate ? (
          <TableHead align="end" className={rankingsStyles.wideOnly} scope="col">
            <Abbr
              full={t("portal.rankings.col.perMatch.full")}
              short={t("portal.rankings.col.perMatch")}
            />
          </TableHead>
        ) : null}
        <TableHead align="end" aria-sort="descending" scope="col">
          {t(`competition.rankings.metric.${kind}`)}
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
