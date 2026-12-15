"use client";

import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueries } from "@tanstack/react-query";
import { CaretRightIcon, DotsThreeIcon, TrophyIcon } from "@phosphor-icons/react";
import type { CompetitionCoverDto, CompetitionDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Caption,
  Card,
  CardContent,
  CardHeader,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Heading,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  competitionFormatLabel,
  competitionGameEditionLabel,
} from "@/modules/competitions/presentation/competition-labels.ts";
import { competitionCoverSrc } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import { listCompetitionParticipants } from "@/modules/competitions/presentation/competitions-browser-client.ts";
import { ResponsiveDataView } from "@/shared/presentation/data-view/responsive-data-view.tsx";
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
    overflow: "hidden",
    color: colors.foreground,
    fontWeight: 600,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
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
  mobileTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    minWidth: 0,
  },
  mobileMeta: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem 0.75rem",
    minWidth: 0,
  },
  mobileMetaPair: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
  },
});

export function OrganizationHomeCompetitionsTable({
  competitions,
  organizationId,
}: {
  readonly competitions: readonly CompetitionDto[];
  readonly organizationId: string;
}) {
  const { locale, t } = useI18n();
  const titleId = useId();
  const numberFormat = getNumberFormat(locale);
  const bodyCell = applyStyles(layout.bodyCell);
  const actionsCell = applyStyles(layout.bodyCell, layout.alignCenter);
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
    const teamLabel = approved === null || approved === 0 ? null : numberFormat.format(approved);
    const countPending = competition.approvedTeamsCount === undefined && query?.isPending === true;
    const subtitle = `${competitionFormatLabel(competition.format, t)} · ${competitionGameEditionLabel(competition.gameEdition)}`;
    const statusLabel = organizationCompetitionStatusLabel(competition.status, t);

    return { start, href, teamLabel, countPending, subtitle, statusLabel };
  }

  return (
    <Card className={layout.card}>
      <CardHeader className={layout.header}>
        <Heading className={typography.title} id={titleId}>
          {t("org.home.competitions")}
        </Heading>
        <TextLink
          className={layout.action}
          render={<Link params={{ orgId: organizationId }} to="/orgs/$orgId/competitions" />}
          text="caption"
        >
          {t("org.home.competitions.viewAll")}
          <CaretRightIcon aria-hidden {...applyStyles(layout.chevron)} />
        </TextLink>
      </CardHeader>
      <CardContent className={layout.tableContent}>
        <ResponsiveDataView
          getKey={(competition) => competition.id}
          items={competitions}
          listLabelledBy={titleId}
          renderMobileItem={(competition, index) => {
            const { start, href, teamLabel, countPending, subtitle, statusLabel } = rowModel(
              competition,
              index,
            );
            return (
              <>
                <div {...applyStyles(styles.mobileTop)}>
                  <div {...applyStyles(layout.identity)}>
                    <CompetitionCover cover={competition.cover} />
                    <span {...applyStyles(layout.copy)}>
                      <Link params={href.params} to={href.to} {...applyStyles(styles.nameLink)}>
                        {competition.name}
                      </Link>
                      <Caption {...applyStyles(styles.subtitle)}>{subtitle}</Caption>
                    </span>
                  </div>
                  <CompetitionActions competition={competition} dense={false} />
                </div>
                <div {...applyStyles(styles.mobileMeta)}>
                  <StatusBadge
                    domain="competition"
                    label={statusLabel}
                    status={competition.status}
                  />
                  <Caption as="span" className={styles.mobileMetaPair}>
                    <span>{`${t("org.home.table.teams")}:`}</span>
                    {countPending ? (
                      <Skeleton {...applyStyles(styles.countSkeleton)} />
                    ) : (
                      <span {...applyStyles(teamLabel === null && styles.missing)}>
                        {teamLabel ?? "—"}
                      </span>
                    )}
                  </Caption>
                  {start ? <Caption as="span">{start}</Caption> : null}
                </div>
              </>
            );
          }}
          renderTable={(rows) => (
            <Table containerLabelledBy={titleId}>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("org.home.table.name")}</TableHead>
                  <TableHead>{t("org.home.table.status")}</TableHead>
                  <TableHead>{t("org.home.table.teams")}</TableHead>
                  <TableHead>{t("org.home.table.start")}</TableHead>
                  <TableHead align="center">{t("org.home.table.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((competition, index) => {
                  const { start, href, teamLabel, countPending, subtitle, statusLabel } = rowModel(
                    competition,
                    index,
                  );
                  return (
                    <TableRow key={competition.id}>
                      <TableCell className={bodyCell.className} style={bodyCell.style}>
                        <div {...applyStyles(layout.identity)}>
                          <CompetitionCover cover={competition.cover} />
                          <span {...applyStyles(layout.copy)}>
                            <Link
                              params={href.params}
                              to={href.to}
                              {...applyStyles(styles.nameLink)}
                            >
                              {competition.name}
                            </Link>
                            <Caption {...applyStyles(styles.subtitle)}>{subtitle}</Caption>
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className={bodyCell.className} style={bodyCell.style}>
                        <StatusBadge
                          domain="competition"
                          label={statusLabel}
                          status={competition.status}
                        />
                      </TableCell>
                      <TableCell className={bodyCell.className} style={bodyCell.style}>
                        {countPending ? (
                          <Skeleton {...applyStyles(styles.countSkeleton)} />
                        ) : (
                          <span {...applyStyles(teamLabel === null && styles.missing)}>
                            {teamLabel ?? "—"}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className={bodyCell.className} style={bodyCell.style}>
                        <span {...applyStyles(start === null && styles.missing)}>
                          {start ?? "—"}
                        </span>
                      </TableCell>
                      <TableCell
                        className={actionsCell.className}
                        style={{ ...actionsCell.style, textAlign: "center" }}
                      >
                        <CompetitionActions competition={competition} dense />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          surface="card"
        />
      </CardContent>
    </Card>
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
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={t("org.home.actions.menu", { name: competition.name })}
            dense={dense}
            size="icon"
            type="button"
            variant="ghost"
          />
        }
      >
        <DotsThreeIcon aria-hidden="true" size={20} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem render={<Link params={open.params} to={open.to} />}>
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
          {t("org.home.actions.teams")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
