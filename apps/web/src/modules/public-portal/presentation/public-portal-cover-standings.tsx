import { Fragment, useId } from "react";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon, DotsThreeIcon, SoccerBallIcon, TrophyIcon } from "@phosphor-icons/react";
import type { PublicStandingRowDto, PublicStandingTableDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Caption,
  Card,
  CardContent,
  CardHeader,
  Heading,
  Score,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
  TextLink,
  typography,
  vis,
} from "@futrob/ui";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  publicStandingsCut,
  type FeaturedStandings,
  type PortalRef,
} from "./public-portal-model.ts";
import { PortalPointsDeducted } from "./public-portal-shared.tsx";
import { PortalTeamIdentity } from "./public-portal-team-identity.tsx";
import { coverStyles } from "./public-portal-cover.styles.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const MINI_STANDINGS_LIMIT = 5;

interface StandingsContentProps {
  readonly headingId: string;
  readonly portalRef: PortalRef;
  readonly table: PublicStandingTableDto;
}

// Use the same row objects as the featured result. Places may be shared or skipped.
function miniTableRows(table: PublicStandingTableDto, comparison: FeaturedStandings | null) {
  const visible: { row: PublicStandingRowDto; featured: boolean; skipped: number }[] = [];
  let skipped = 0;
  for (const row of table.rows) {
    const featured = row === comparison?.home || row === comparison?.away;
    if (!featured && visible.length >= MINI_STANDINGS_LIMIT) {
      if (!comparison) break;
      skipped++;
      continue;
    }
    visible.push({ row, featured, skipped });
    skipped = 0;
  }
  return visible;
}

function CoverMiniTable({
  headingId,
  portalRef,
  table,
  comparison,
}: StandingsContentProps & {
  readonly comparison: FeaturedStandings | null;
}) {
  const { locale, t } = useI18n();
  const signed = getNumberFormat(locale, { signDisplay: "exceptZero" });
  const cut = publicStandingsCut(table);
  const visible = miniTableRows(table, comparison);

  return (
    <>
      <Table containerLabelledBy={headingId}>
        <TableHeader>
          <TableRow>
            <TableHead className={[coverStyles.miniCell, coverStyles.miniPosCell]} scope="col">
              {t("standings.col.position")}
            </TableHead>
            <TableHead className={coverStyles.miniCell} scope="col">
              {t("standings.col.team")}
            </TableHead>
            <TableHead align="end" className={coverStyles.miniCell} scope="col">
              {t("standings.col.played")}
            </TableHead>
            <TableHead
              align="end"
              className={[coverStyles.miniCell, coverStyles.extraColumn]}
              scope="col"
            >
              {t("standings.col.goalDifference")}
            </TableHead>
            <TableHead align="end" className={coverStyles.miniCell} scope="col">
              {t("standings.col.points")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map(({ row, featured, skipped }) => (
            <Fragment key={`${row.position}:${row.teamName}`}>
              {skipped > 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className={coverStyles.gapCell}>
                    <Caption as="span" className={coverStyles.gapLabel}>
                      <DotsThreeIcon aria-hidden="true" size={18} weight="bold" />
                      {t("portal.cover.standingsGap", { count: skipped })}
                    </Caption>
                  </TableCell>
                </TableRow>
              ) : null}
              <TableRow className={featured && coverStyles.featuredRow}>
                <TableCell className={[coverStyles.miniCell, coverStyles.miniPosCell]}>
                  {cut !== null && row.position <= cut ? (
                    <span aria-hidden="true" {...applyStyles(coverStyles.zoneBar)} />
                  ) : null}
                  <Score as="span" size="table">
                    {row.position}
                  </Score>
                  {featured ? (
                    <span {...applyStyles(vis.srOnly)}>{t("portal.cover.featured.label")}</span>
                  ) : null}
                </TableCell>
                <TableCell className={coverStyles.miniCell}>
                  <PortalTeamIdentity
                    className={coverStyles.teamRow}
                    portalRef={portalRef}
                    teamRef={row.teamRef}
                    from="cover"
                  >
                    {featured ? (
                      <SoccerBallIcon
                        aria-hidden="true"
                        size={16}
                        {...applyStyles(coverStyles.matchIcon)}
                      />
                    ) : (
                      <ClubCrestAvatar imageUrl={null} name={row.teamName} />
                    )}
                    <Text className={coverStyles.teamName} weight="semibold">
                      {row.teamName}
                      {row.teamRef ? (
                        <CaretRightIcon
                          aria-hidden="true"
                          size={14}
                          {...applyStyles(coverStyles.profileCaret)}
                        />
                      ) : null}
                    </Text>
                  </PortalTeamIdentity>
                </TableCell>
                <TableCell align="end" className={coverStyles.miniCell}>
                  {row.played}
                </TableCell>
                <TableCell align="end" className={[coverStyles.miniCell, coverStyles.extraColumn]}>
                  {signed.format(row.goalDifference)}
                </TableCell>
                <TableCell align="end" className={[coverStyles.miniCell, coverStyles.miniPoints]}>
                  {row.points}
                  <PortalPointsDeducted points={row.pointsDeducted} />
                </TableCell>
              </TableRow>
            </Fragment>
          ))}
        </TableBody>
      </Table>
      {comparison ? (
        <Caption as="p" className={coverStyles.cutNote}>
          <SoccerBallIcon aria-hidden="true" size={16} {...applyStyles(coverStyles.matchIcon)} />
          {t("portal.cover.featured.label")}
        </Caption>
      ) : null}
      {cut !== null ? (
        <Caption as="p" className={coverStyles.cutNote}>
          <span aria-hidden="true" {...applyStyles(coverStyles.zoneBar, coverStyles.zoneKey)} />
          {table.stageKind === "groups"
            ? t("standings.groupCut", { count: cut })
            : t("standings.playoffCut", { count: cut })}
        </Caption>
      ) : null}
    </>
  );
}

function CoverPodium({ headingId, portalRef, table }: StandingsContentProps) {
  const { locale, t } = useI18n();
  const signed = getNumberFormat(locale, { signDisplay: "exceptZero" });
  // Keep shared places and gaps. A withdrawal never promotes a lower row.
  const places = table.rows.filter((row) => !row.withdrawn && row.position <= 3);
  return (
    <ol aria-labelledby={headingId} {...applyStyles(coverStyles.podium)}>
      {places.map((row) => (
        <li
          key={`${row.position}:${row.teamName}`}
          value={row.position}
          {...applyStyles(coverStyles.podiumRow)}
        >
          <span {...applyStyles(typography.body, coverStyles.place)}>
            <span {...applyStyles(vis.srOnly)}>
              {t("standings.col.position.full")} {row.position}
            </span>
            {row.position === 1 ? (
              <TrophyIcon
                aria-hidden="true"
                weight="fill"
                size={20}
                {...applyStyles(coverStyles.trophy)}
              />
            ) : (
              <span aria-hidden="true">
                {t("portal.teams.position", { position: row.position })}
              </span>
            )}
          </span>
          <PortalTeamIdentity
            className={coverStyles.teamRow}
            portalRef={portalRef}
            teamRef={row.teamRef}
            from="cover"
          >
            <ClubCrestAvatar className={coverStyles.crestMd} imageUrl={null} name={row.teamName} />
            <div {...applyStyles(coverStyles.podiumTeam)}>
              <Text weight="semibold" className={coverStyles.teamName}>
                {row.teamName}
                {row.teamRef ? (
                  <CaretRightIcon
                    aria-hidden="true"
                    size={14}
                    {...applyStyles(coverStyles.profileCaret)}
                  />
                ) : null}
              </Text>
              <Caption as="span" className={coverStyles.record}>
                <span>{t("portal.cover.matchesPlayed", { count: row.played })}</span>
                <span>
                  {t("portal.cover.podium.record", {
                    wins: row.wins,
                    draws: row.draws,
                    losses: row.losses,
                  })}
                </span>
                {row.byes ? <span>{t("standings.swiss.byes", { count: row.byes })}</span> : null}
                <span {...applyStyles(coverStyles.extraStat)}>
                  {t("standings.col.goalDifference")} {signed.format(row.goalDifference)}
                </span>
              </Caption>
            </div>
          </PortalTeamIdentity>
          <div {...applyStyles(coverStyles.podiumTotal)}>
            <Score
              as="span"
              size="table"
              className={row.position === 1 && coverStyles.championPoints}
            >
              {t("standings.summary.points", {
                points: getNumberFormat(locale).format(row.points),
              })}
            </Score>
            <PortalPointsDeducted points={row.pointsDeducted} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function CoverStandingsCard({
  comparison,
  groupAnchor,
  portalRef,
  table,
  podium,
}: {
  readonly portalRef: PortalRef;
  readonly groupAnchor?: string;
  readonly table: PublicStandingTableDto;
  readonly podium: boolean;
  readonly comparison: FeaturedStandings | null;
}) {
  const { t } = useI18n();
  const headingId = useId();
  const groupTitle = table.groupLabel
    ? t("standings.group.title", { label: table.groupLabel })
    : null;

  return (
    <Card className={coverStyles.sectionCard}>
      <CardHeader className={[coverStyles.sectionHeader, podium && coverStyles.podiumHeader]}>
        <Heading as="h2" className={typography.title} id={headingId}>
          {podium
            ? t("portal.cover.podium")
            : groupTitle
              ? `${t("portal.cover.standings")} · ${groupTitle}`
              : t("portal.cover.standings")}
        </Heading>
        <TextLink
          className={coverStyles.sectionAction}
          render={
            <Link
              hash={groupAnchor}
              params={portalRef}
              to="/$organizationSlug/$competitionKey/standings"
            />
          }
          text="caption"
        >
          {t("portal.cover.standingsLink")}
          <CaretRightIcon aria-hidden="true" size={16} />
        </TextLink>
      </CardHeader>
      <CardContent className={coverStyles.sectionBody}>
        {podium ? (
          <CoverPodium headingId={headingId} table={table} portalRef={portalRef} />
        ) : (
          <CoverMiniTable
            headingId={headingId}
            table={table}
            portalRef={portalRef}
            comparison={comparison}
          />
        )}
      </CardContent>
    </Card>
  );
}
