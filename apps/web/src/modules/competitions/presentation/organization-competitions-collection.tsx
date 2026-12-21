"use client";

import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRightIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretUpIcon,
  TrophyIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import type { CompetitionCoverDto, CompetitionDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Caption,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuActionsTrigger,
  typography,
  vis,
} from "@futrob/ui";
import {
  formatCompetitionStart,
  organizationCompetitionHref,
  organizationCompetitionStatusLabel,
} from "@/modules/organizations/presentation/organization-home-copy.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { competitionCoverSrc } from "./competition-cover-assets.ts";
import { competitionFormatLabel } from "./competition-labels.ts";
import { styles } from "./organization-competitions-page.styles.ts";
import type { CompetitionGroup } from "./organization-competitions-search.ts";

function formatCapacity(
  competition: CompetitionDto,
  numberFormat: Intl.NumberFormat,
  t: Translator,
) {
  const { approvedTeamsCount, teams } = competition;
  if (approvedTeamsCount === undefined) return t("org.competitions.capacity.noData");
  const approved = numberFormat.format(approvedTeamsCount);
  return teams.max === null
    ? approved
    : t("org.competitions.capacity.ratio", { approved, max: numberFormat.format(teams.max) });
}

interface RowProps {
  readonly competition: CompetitionDto;
  readonly locale: string;
  readonly numberFormat: Intl.NumberFormat;
  readonly t: Translator;
}

export function CompetitionsCollection({
  groups,
  collapsed,
  onToggle,
  ...props
}: Omit<RowProps, "competition"> & {
  readonly groups: readonly {
    readonly group: CompetitionGroup;
    readonly items: readonly CompetitionDto[];
  }[];
  readonly collapsed: readonly CompetitionGroup[];
  readonly onToggle: (group: CompetitionGroup) => void;
}) {
  const prefix = useId();
  const { t, numberFormat } = props;
  return (
    <div {...applyStyles(styles.groups)}>
      {groups.map(({ group, items }) => {
        const isOpen = !collapsed.includes(group);
        const Arrow = isOpen ? CaretUpIcon : CaretDownIcon;
        const title =
          group === "finished"
            ? t("org.competitions.group.completed")
            : t(`org.competitions.tabs.${group}`);
        const id = prefix + group;
        return (
          <section key={group} aria-labelledby={id}>
            <h2 {...applyStyles(styles.groupTitle)}>
              <button
                id={id}
                type="button"
                aria-expanded={isOpen}
                aria-controls={isOpen ? id + "-items" : undefined}
                onClick={() => onToggle(group)}
                {...applyStyles(typography.title, styles.toggle, !isOpen && styles.muted)}
              >
                {title}
                <Badge appearance="inline">{numberFormat.format(items.length)}</Badge>
                <Arrow aria-hidden size={16} {...applyStyles(styles.chevron)} />
              </button>
            </h2>
            {isOpen ? (
              <ul id={id + "-items"} aria-label={title} {...applyStyles(styles.list)}>
                {items.map((competition) => (
                  <CompetitionRow key={competition.id} competition={competition} {...props} />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function CompetitionRow({ competition, locale, numberFormat, t }: RowProps) {
  const href = organizationCompetitionHref(
    competition.organizationId,
    competition.id,
    competition.status,
  );
  const date = formatCompetitionStart(competition.schedule.startsOn, locale);
  const shortcut =
    competition.status === "registration"
      ? {
          to: "/orgs/$orgId/competitions/$competitionId/teams" as const,
          label: t("org.home.actions.teams"),
        }
      : competition.status === "published"
        ? {
            to: "/orgs/$orgId/competitions/$competitionId/encounters" as const,
            label: t("org.competitions.actions.encounters"),
          }
        : {
            to: href.to,
            label: t(
              competition.status === "draft" ? "org.home.actions.configure" : "org.home.summary",
            ),
          };
  return (
    <li {...applyStyles(styles.row)}>
      <CompetitionCover cover={competition.cover} />
      <div {...applyStyles(styles.copy)}>
        <Link params={href.params} to={href.to} {...applyStyles(typography.body, styles.nameLink)}>
          {competition.name}
        </Link>
        <Caption as="span" className={styles.subtitle}>
          {competitionFormatLabel(competition.format, t)}
        </Caption>
      </div>
      <div {...applyStyles(styles.status)}>
        <StatusBadge
          domain="competition"
          label={organizationCompetitionStatusLabel(competition.status, t)}
          status={competition.status}
        />
      </div>
      <div {...applyStyles(styles.metadata)}>
        <span {...applyStyles(typography.caption, styles.meta, styles.teams)}>
          <UsersThreeIcon aria-hidden size={15} />
          <span {...applyStyles(vis.srOnly)}>{t("org.home.table.teams")} </span>
          <span>{formatCapacity(competition, numberFormat, t)}</span>
        </span>
        <span {...applyStyles(typography.caption, styles.meta, styles.date)}>
          <CalendarBlankIcon aria-hidden size={15} />
          <span {...applyStyles(vis.srOnly)}>{t("org.home.table.start")} </span>
          {date ?? t("org.home.table.noStart")}
        </span>
      </div>
      <Link
        params={href.params}
        to={shortcut.to}
        {...applyStyles(typography.caption, styles.shortcut)}
      >
        {shortcut.label}
        <span {...applyStyles(vis.srOnly)}> · {competition.name}</span>
        <ArrowUpRightIcon aria-hidden size={14} />
      </Link>
      <div {...applyStyles(styles.actions)}>
        <CompetitionActions competition={competition} />
      </div>
    </li>
  );
}

function CompetitionCover({ cover }: { readonly cover: CompetitionCoverDto }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <TrophyIcon aria-hidden="true" size={20} {...applyStyles(styles.cover, styles.trophy)} />
    );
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
  const open = organizationCompetitionHref(
    competition.organizationId,
    competition.id,
    competition.status,
  );
  const params = { orgId: competition.organizationId, competitionId: competition.id };
  return (
    <DropdownMenu>
      <DropdownMenuActionsTrigger label={t("org.home.actions.menu", { name: competition.name })} />
      <DropdownMenuContent align="end" contextLabel={competition.name}>
        <DropdownMenuItem render={<Link params={open.params} to={open.to} />}>
          <TrophyIcon aria-hidden />
          {competition.status === "draft"
            ? t("org.home.actions.configure")
            : t("org.home.actions.open")}
        </DropdownMenuItem>
        <DropdownMenuItem
          render={<Link params={params} to="/orgs/$orgId/competitions/$competitionId/teams" />}
        >
          <UsersThreeIcon aria-hidden />
          {t("org.home.actions.teams")}
        </DropdownMenuItem>
        {competition.status !== "draft" ? (
          <DropdownMenuItem
            render={
              <Link params={params} to="/orgs/$orgId/competitions/$competitionId/encounters" />
            }
          >
            <CalendarBlankIcon aria-hidden />
            {t("org.competitions.actions.encounters")}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
