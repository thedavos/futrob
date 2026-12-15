"use client";

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { DotsThreeIcon, TrophyIcon } from "@phosphor-icons/react";
import type {
  CompetitionCoverDto,
  CompetitionDto,
  CompetitionStatusDto,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Button,
  Caption,
  Card,
  CardContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { competitionCoverSrc } from "./competition-cover-assets.ts";
import {
  competitionFormatLabel,
  competitionGameEditionLabel,
  competitionListBadgeVariant,
} from "./competition-labels.ts";
import { styles } from "./organization-competitions-page.styles.ts";

interface CompetitionCapacityView {
  readonly label: string;
  readonly missing: boolean;
}

function competitionHref(competition: CompetitionDto) {
  const params = { orgId: competition.organizationId, competitionId: competition.id };
  if (competition.status === "draft") {
    return {
      to: "/orgs/$orgId/competitions/$competitionId/setup" as const,
      params,
    };
  }
  return {
    to: "/orgs/$orgId/competitions/$competitionId" as const,
    params,
  };
}

function competitionStatusCopy(status: CompetitionStatusDto, t: Translator): string {
  switch (status) {
    case "draft":
      return t("org.home.status.draft");
    case "registration":
      return t("org.home.status.registration");
    case "published":
      return t("org.home.status.published");
    case "paused":
      return t("org.home.status.paused");
    case "finished":
      return t("org.home.status.finished");
    case "archived":
      return t("org.home.status.archived");
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

function formatStartDate(startsOn: string | null, locale: string): string | null {
  if (!startsOn) return null;
  return getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${startsOn}T00:00:00Z`));
}

function formatCapacity(
  competition: CompetitionDto,
  numberFormat: Intl.NumberFormat,
  t: Translator,
): CompetitionCapacityView {
  if (competition.approvedTeamsCount === undefined) {
    return { label: t("org.competitions.capacity.noData"), missing: true };
  }
  const approved = numberFormat.format(competition.approvedTeamsCount);
  if (competition.teams.max !== null) {
    return {
      label: t("org.competitions.capacity.ratio", {
        approved,
        max: numberFormat.format(competition.teams.max),
      }),
      missing: false,
    };
  }
  return { label: approved, missing: false };
}

export function CompetitionsCollection({
  competitions,
  locale,
  numberFormat,
  t,
}: {
  readonly competitions: readonly CompetitionDto[];
  readonly locale: string;
  readonly numberFormat: Intl.NumberFormat;
  readonly t: Translator;
}) {
  const bodyCell = applyStyles(styles.bodyCell);
  const actionsCell = applyStyles(styles.bodyCell, styles.alignCenter);

  return (
    <Card className={styles.card}>
      <CardContent className={styles.cardContent}>
        <div {...applyStyles(styles.desktopOnly)}>
          <Table aria-label={t("org.competitions.table.label")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("org.home.table.name")}</TableHead>
                <TableHead>{t("org.home.table.status")}</TableHead>
                <TableHead align="end">{t("org.competitions.table.capacity")}</TableHead>
                <TableHead>{t("org.home.table.start")}</TableHead>
                <TableHead align="center">{t("org.home.table.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {competitions.map((competition) => {
                const href = competitionHref(competition);
                const capacity = formatCapacity(competition, numberFormat, t);
                const start = formatStartDate(competition.schedule.startsOn, locale);
                return (
                  <TableRow key={competition.id}>
                    <TableCell className={bodyCell.className} style={bodyCell.style}>
                      <div {...applyStyles(styles.identity)}>
                        <CompetitionCover cover={competition.cover} />
                        <span {...applyStyles(styles.copy)}>
                          <Link params={href.params} to={href.to} {...applyStyles(styles.nameLink)}>
                            {competition.name}
                          </Link>
                          <Caption {...applyStyles(styles.subtitle)}>
                            {`${competitionFormatLabel(competition.format, t)} · ${competitionGameEditionLabel(competition.gameEdition)}`}
                          </Caption>
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className={bodyCell.className} style={bodyCell.style}>
                      <Badge
                        className={styles.badge}
                        variant={competitionListBadgeVariant(competition.status)}
                      >
                        <span aria-hidden="true" {...applyStyles(styles.dot)} />
                        {competitionStatusCopy(competition.status, t)}
                      </Badge>
                    </TableCell>
                    <TableCell align="end" className={bodyCell.className} style={bodyCell.style}>
                      <span
                        {...applyStyles(styles.capacityValue, capacity.missing && styles.missing)}
                      >
                        {capacity.label}
                      </span>
                    </TableCell>
                    <TableCell className={bodyCell.className} style={bodyCell.style}>
                      <span {...applyStyles(start === null && styles.missing)}>{start ?? "—"}</span>
                    </TableCell>
                    <TableCell
                      className={actionsCell.className}
                      style={{ ...actionsCell.style, textAlign: "center" }}
                    >
                      <CompetitionActions competition={competition} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <ul
          aria-label={t("org.competitions.table.label")}
          {...applyStyles(styles.mobileOnly, styles.mobileList)}
        >
          {competitions.map((competition) => {
            const href = competitionHref(competition);
            const capacity = formatCapacity(competition, numberFormat, t);
            const start = formatStartDate(competition.schedule.startsOn, locale);
            return (
              <li key={competition.id} {...applyStyles(styles.mobileItem)}>
                <div {...applyStyles(styles.mobileTop)}>
                  <div {...applyStyles(styles.identity)}>
                    <CompetitionCover cover={competition.cover} />
                    <span {...applyStyles(styles.copy)}>
                      <Link params={href.params} to={href.to} {...applyStyles(styles.nameLink)}>
                        {competition.name}
                      </Link>
                      <Caption {...applyStyles(styles.subtitle)}>
                        {`${competitionFormatLabel(competition.format, t)} · ${competitionGameEditionLabel(competition.gameEdition)}`}
                      </Caption>
                    </span>
                  </div>
                  <CompetitionActions competition={competition} />
                </div>
                <div {...applyStyles(styles.mobileMeta)}>
                  <Badge
                    className={styles.badge}
                    variant={competitionListBadgeVariant(competition.status)}
                  >
                    <span aria-hidden="true" {...applyStyles(styles.dot)} />
                    {competitionStatusCopy(competition.status, t)}
                  </Badge>
                  <Caption as="span" className={styles.mobileMetaPair}>
                    <span>{t("org.competitions.table.capacity")}:</span>
                    <span {...applyStyles(capacity.missing ? styles.missing : null)}>
                      {capacity.label}
                    </span>
                  </Caption>
                  {start ? <Caption as="span">{start}</Caption> : null}
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

function CompetitionCover({ cover }: { readonly cover: CompetitionCoverDto }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <TrophyIcon aria-hidden="true" size={20} {...applyStyles(styles.trophy)} />;
  }
  return (
    <img
      alt=""
      data-outline="none"
      onError={() => setFailed(true)}
      src={competitionCoverSrc(cover)}
      {...applyStyles(styles.cover)}
    />
  );
}

function CompetitionActions({ competition }: { readonly competition: CompetitionDto }) {
  const { t } = useI18n();
  const open = competitionHref(competition);
  const params = { orgId: competition.organizationId, competitionId: competition.id };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={t("org.home.actions.menu", { name: competition.name })}
            dense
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
          render={<Link params={params} to="/orgs/$orgId/competitions/$competitionId/teams" />}
        >
          {t("org.home.actions.teams")}
        </DropdownMenuItem>
        {competition.status !== "draft" ? (
          <DropdownMenuItem
            render={
              <Link params={params} to="/orgs/$orgId/competitions/$competitionId/encounters" />
            }
          >
            {t("org.competitions.actions.encounters")}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
