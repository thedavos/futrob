import type { PublicRankingKindDto } from "@futrob/api-contracts";
import { Link } from "@tanstack/react-router";
import { applyStyles, typography, TableHead, TableHeader, TableRow } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useActivePortalTab } from "./use-active-portal-tab.ts";
import {
  rankingUsesPerMatchRate,
  PORTAL_RANKING_KINDS,
  type PortalRef,
} from "./public-portal-model.ts";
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

export function RankingKinds({
  current,
  team,
  portalRef,
}: {
  readonly current: PublicRankingKindDto;
  readonly team?: string;
  readonly portalRef: PortalRef;
}) {
  const { t } = useI18n();
  const strip = useActivePortalTab<HTMLElement>(current);
  return (
    <nav
      ref={strip}
      aria-label={t("portal.rankings.kinds")}
      {...applyStyles(rankingsStyles.kindsWrap)}
    >
      <ul {...applyStyles(rankingsStyles.kinds)}>
        {PORTAL_RANKING_KINDS.map((kind) => (
          <li key={kind}>
            <Link
              aria-current={kind === current ? "page" : undefined}
              params={portalRef}
              search={{ kind, team }}
              to="/$organizationSlug/$competitionKey/rankings"
              {...applyStyles(
                typography.label,
                rankingsStyles.kind,
                kind === current && rankingsStyles.kindActive,
              )}
            >
              {t(`competition.rankings.kind.${kind}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
