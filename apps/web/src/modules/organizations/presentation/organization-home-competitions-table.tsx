"use client";

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueries } from "@tanstack/react-query";
import { CalendarBlankIcon, UsersThreeIcon, TrophyIcon } from "@phosphor-icons/react";
import type { CompetitionCoverDto, CompetitionDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Caption,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuActionsTrigger,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  vis,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { competitionFormatLabel } from "@/modules/competitions/presentation/competition-labels.ts";
import { competitionCoverSrc } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import { listCompetitionParticipants } from "@/modules/competitions/presentation/competitions-browser-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import {
  formatCompetitionStart,
  organizationCompetitionHref,
  organizationCompetitionStatusLabel,
} from "./organization-home-copy.ts";
import { organizationHomeLayout as layout } from "./organization-home.styles.ts";

const styles = stylex.create({
  trophy: {
    flexShrink: 0,
    color: colors.primary,
  },
  nameLink: {
    display: "block",
    maxWidth: "100%",
    overflowWrap: "anywhere",
    color: colors.foreground,
    fontWeight: 600,
    textDecorationLine: {
      default: "none",
      ":hover": "underline",
    },
  },
  subtitle: {
    overflow: "hidden",
    color: colors.mutedForeground,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  missing: {
    color: colors.mutedForeground,
  },
  countSkeleton: {
    display: "inline-block",
    width: "1.5rem",
    height: "1rem",
  },
  mobileRow: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0,1fr) auto",
    alignItems: "center",
    gap: "0.5rem",
    paddingBlock: "0.75rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  mobileCopy: {
    minHeight: "var(--control-height-touch)",
    justifyContent: "center",
    color: colors.foreground,
    textDecorationLine: "none",
    borderRadius: "var(--corner-md)",
    display: "flex",
    flexDirection: "column",
    gap: "0.375rem",
    alignItems: "flex-start",
    minWidth: 0,
  },
  mobileMeta: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    rowGap: "0.375rem",
    columnGap: "1rem",
  },
  mobileMetaPair: { display: "inline-flex", alignItems: "center", gap: "0.25rem" },
  fixed: { whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
  table: { tableLayout: "fixed" },
  statusColumn: { width: "26%" },
  countColumn: { width: "14%" },
  dateColumn: { width: "19%" },
  head: { paddingInline: "0.5rem", paddingRight: "0.5rem" },
  actionHead: { width: "3rem", paddingInline: 0, paddingRight: 0 },
});

export function OrganizationHomeCompetitionsTable({
  competitions,
  titleId,
  organizationId,
}: {
  readonly competitions: readonly CompetitionDto[];
  readonly titleId: string;
  readonly organizationId: string;
}) {
  const { locale, t } = useI18n();

  const numberFormat = getNumberFormat(locale);
  const participantQueries = useQueries({
    queries: competitions.map((competition) => ({
      queryKey: queryKeys.competitions.participants(organizationId, competition.id),
      queryFn: () => listCompetitionParticipants(organizationId, competition.id),
      enabled: competition.approvedTeamsCount === undefined,
    })),
  });

  function rowModel(competition: CompetitionDto, index: number) {
    const query = participantQueries[index];
    const approved =
      competition.approvedTeamsCount !== undefined
        ? competition.approvedTeamsCount
        : query?.isSuccess === true
          ? query.data.participants.filter((entry) => entry.status === "approved").length
          : null;
    const start = formatCompetitionStart(competition.schedule.startsOn, locale);
    const href = organizationCompetitionHref(
      competition.organizationId,
      competition.id,
      competition.status,
    );
    const teamLabel = approved === null ? t("player.noData") : numberFormat.format(approved);
    const capacity =
      approved !== null && competition.teams.max !== null
        ? numberFormat.format(competition.teams.max)
        : null;
    const countPending = competition.approvedTeamsCount === undefined && query?.isPending === true;
    const subtitle = competitionFormatLabel(competition.format, t);
    const statusLabel = organizationCompetitionStatusLabel(competition.status, t);

    const teams = countPending ? (
      <Skeleton className={styles.countSkeleton} />
    ) : (
      <span {...applyStyles(styles.fixed, approved === null && styles.missing)}>
        {teamLabel}
        {capacity && <span {...applyStyles(styles.missing)}> / {capacity}</span>}
      </span>
    );
    return { start, href, teams, subtitle, statusLabel };
  }

  return (
    <>
      <div {...applyStyles(layout.desktop)}>
        <Table
          dense
          containerLabelledBy={titleId}
          aria-labelledby={titleId}
          className={styles.table}
        >
          <TableHeader>
            <TableRow>
              <TableHead className={styles.head}>{t("org.home.table.name")}</TableHead>
              <TableHead className={[styles.head, styles.statusColumn]}>
                {t("org.home.table.status")}
              </TableHead>
              <TableHead className={[styles.head, styles.countColumn]}>
                {t("org.home.table.teams")}
              </TableHead>
              <TableHead className={[styles.head, styles.dateColumn]}>
                {t("org.home.table.start")}
              </TableHead>
              <TableHead className={styles.actionHead}>
                <span {...applyStyles(vis.srOnly)}>{t("org.home.table.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {competitions.map((competition, index) => {
              const { start, href, teams, subtitle, statusLabel } = rowModel(competition, index);
              return (
                <TableRow key={competition.id}>
                  <TableCell className={layout.bodyCell}>
                    <div {...applyStyles(layout.identity)}>
                      <CompetitionCover cover={competition.cover} />
                      <div {...applyStyles(layout.copy)}>
                        <Link params={href.params} to={href.to} {...applyStyles(styles.nameLink)}>
                          {competition.name}
                        </Link>
                        <Caption className={styles.subtitle}>{subtitle}</Caption>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className={layout.bodyCell}>
                    <StatusBadge
                      domain="competition"
                      appearance="inline"
                      label={statusLabel}
                      status={competition.status}
                    />
                  </TableCell>
                  <TableCell className={layout.bodyCell}>{teams}</TableCell>
                  <TableCell
                    className={[layout.bodyCell, styles.fixed, start === null && styles.missing]}
                  >
                    {start ?? t("org.home.table.noStart")}
                  </TableCell>
                  <TableCell className={layout.alignCenter} align="center">
                    <CompetitionActions competition={competition} dense />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <ul aria-labelledby={titleId} {...applyStyles(layout.list)}>
        {competitions.map((competition, index) => {
          const { start, href, teams, statusLabel } = rowModel(competition, index);
          return (
            <li key={competition.id} {...applyStyles(styles.mobileRow)}>
              <CompetitionCover cover={competition.cover} />
              <Link
                params={href.params}
                to={href.to}
                aria-label={competition.name}
                {...applyStyles(styles.mobileCopy)}
              >
                <span {...applyStyles(styles.nameLink)}>{competition.name}</span>
                <div {...applyStyles(styles.mobileMeta)}>
                  <Caption as="span" className={styles.mobileMetaPair}>
                    <CalendarBlankIcon aria-label={t("org.home.table.start")} size={14} />
                    {start ?? t("org.home.table.noStart")}
                  </Caption>
                  <Caption as="span" className={styles.mobileMetaPair}>
                    <UsersThreeIcon aria-label={t("org.home.table.teams")} size={14} />
                    {teams}
                  </Caption>
                </div>
                <StatusBadge
                  domain="competition"
                  appearance="inline"
                  label={statusLabel}
                  status={competition.status}
                />
              </Link>
              <CompetitionActions competition={competition} dense={false} />
            </li>
          );
        })}
      </ul>
    </>
  );
}

function CompetitionCover({ cover }: { readonly cover: CompetitionCoverDto }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <TrophyIcon aria-hidden size={20} {...applyStyles(styles.trophy)} />;
  }
  return (
    <img
      alt=""
      data-outline="none"
      decoding="async"
      height={512}
      loading="lazy"
      onError={() => setFailed(true)}
      src={competitionCoverSrc(cover)}
      width={512}
      {...applyStyles(layout.cover)}
    />
  );
}

function CompetitionActions({
  competition,
  dense,
}: {
  readonly competition: CompetitionDto;
  readonly dense: boolean;
}) {
  const { t } = useI18n();
  const open = organizationCompetitionHref(
    competition.organizationId,
    competition.id,
    competition.status,
  );
  return (
    <DropdownMenu>
      <DropdownMenuActionsTrigger
        label={t("org.home.actions.menu", { name: competition.name })}
        dense={dense}
      />
      <DropdownMenuContent align="end" contextLabel={competition.name}>
        <DropdownMenuItem render={<Link params={open.params} to={open.to} />}>
          <TrophyIcon aria-hidden />
          {competition.status === "draft"
            ? t("org.home.actions.configure")
            : t("org.home.actions.open")}
        </DropdownMenuItem>
        <DropdownMenuItem
          render={
            <Link
              params={{ orgId: competition.organizationId, competitionId: competition.id }}
              to="/orgs/$orgId/competitions/$competitionId/teams"
            />
          }
        >
          <UsersThreeIcon aria-hidden />
          {t("org.home.actions.teams")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
