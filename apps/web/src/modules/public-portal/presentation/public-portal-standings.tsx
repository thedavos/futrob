import { Fragment, useId, useState } from "react";
import { useHydrated } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { CheckCircleIcon, FlagCheckeredIcon } from "@phosphor-icons/react";
import type { GetPublicStandingsResponse, PublicStandingTableDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Caption,
  Score,
  Table,
  TableBody,
  TableCell,
  TableRow,
  typography,
  vis,
} from "@futrob/ui";
import { standingsGroupIds } from "./public-portal-fragments.ts";
import { PortalFormStrip } from "./public-portal-form-strip.tsx";
import type { Destination } from "./public-portal-group-navigation.tsx";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  publicStandingsCut,
  publicStandingsTables,
  type PortalRef,
} from "./public-portal-model.ts";
import { portalUpdateLabel, PortalPointsDeducted } from "./public-portal-shared.tsx";
import {
  focusReturningTeam,
  PortalTeamIdentity,
  type PortalStandingTarget,
} from "./public-portal-team-identity.tsx";
import {
  PortalStandingsHeader,
  groupIndexId,
  StandingsGroupHeader,
  StandingsDetailsToggle,
  standingsDetailFields,
} from "./public-portal-standings-header.tsx";
import type { PortalShareTarget } from "./public-portal-share.tsx";
import { PortalStandingsEmpty } from "./public-portal-standings-empty.tsx";
import { PortalStandingsSummaryStrip } from "./public-portal-standings-summary.tsx";
import { standingsStyles } from "./public-portal-standings.styles.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

import type { ReadStandings } from "./standings-poster-panel.tsx";
import { StandingsShareButton } from "./standings-share-button.tsx";

type Standings = GetPublicStandingsResponse["standings"];

export function PortalStandingsView({
  readStandings,
  portalRef,
  returnTo,
  share,
  standings,
  timeZone = "UTC",
}: {
  readonly timeZone?: string;
  readonly portalRef?: PortalRef;
  readonly share?: PortalShareTarget;
  readonly readStandings?: ReadStandings;
  readonly standings: Standings;
  readonly returnTo?: PortalStandingTarget;
}) {
  const { locale, t } = useI18n();
  const headingId = useId();
  const tableId = useId();
  const hydrated = useHydrated();
  // Only a client-side return may move focus. Leave reloads and direct entries alone.
  const [target] = useState(hydrated ? returnTo : undefined);
  const [showDetails, setShowDetails] = useState(false);

  const tables = publicStandingsTables(standings);
  if (tables.every((table) => table.rows.length === 0)) {
    return <PortalStandingsEmpty portalRef={portalRef} />;
  }

  const updated = portalUpdateLabel(standings.updatedAt, timeZone, locale);
  const isSwiss = standings.swiss !== null;
  const groupIds = standingsGroupIds(tables);
  const groups: Destination[] = [];
  const groupIndexes = tables.map((table, index) => {
    const id = groupIds[index];
    if (!table.groupLabel || !id) return undefined;
    const groupIndex = groups.length;
    groups.push({
      id,
      title: t("standings.group.title", { label: table.groupLabel }),
    });
    return groupIndex;
  });

  return (
    <div {...applyStyles(standingsStyles.stack)}>
      <section
        aria-labelledby={headingId}
        {...applyStyles(standingsStyles.section, stylex.defaultMarker())}
      >
        <h2 id={headingId} {...applyStyles(vis.srOnly)}>
          {t("standings.table.label")}
        </h2>

        <div {...applyStyles(standingsStyles.metaBar)}>
          <p {...applyStyles(standingsStyles.meta)}>
            <Badge variant="approved">
              <CheckCircleIcon aria-hidden="true" size={14} />
              {t("standings.officialBadge")}
            </Badge>
            {standings.swiss ? (
              standings.swiss.isFinal ? (
                <span {...applyStyles(typography.label, standingsStyles.swissFinal)}>
                  <FlagCheckeredIcon aria-hidden="true" size={16} />
                  {t("standings.swiss.final")}
                </span>
              ) : standings.swiss.currentRound !== null ? (
                <span {...applyStyles(typography.label, standingsStyles.swissProgress)}>
                  {t("standings.swiss.round", {
                    current: standings.swiss.currentRound,
                    total: standings.swiss.roundsTotal,
                  })}
                </span>
              ) : (
                <span {...applyStyles(typography.label, standingsStyles.swissProgress)}>
                  {t("standings.swiss.completed", {
                    completed: standings.swiss.roundsCompleted,
                    total: standings.swiss.roundsTotal,
                  })}
                </span>
              )
            ) : null}
          </p>

          <StandingsDetailsToggle
            controls={tables.map((_table, index) => `${tableId}-${index}`).join(" ")}
            expanded={hydrated ? showDetails : undefined}
            onChange={setShowDetails}
          />
          {updated && standings.updatedAt ? (
            <Caption as="span">
              <time dateTime={standings.updatedAt}>
                {t("standings.table.updated", { time: updated })}
              </time>
            </Caption>
          ) : null}
        </div>

        {groups.length > 1 ? (
          <nav
            aria-label={t("portal.standings.groups")}
            id={groupIndexId}
            tabIndex={-1}
            {...applyStyles(standingsStyles.groupIndex, hydrated && standingsStyles.desktopIndex)}
          >
            {groups.map(({ id, title }) => (
              <a
                key={id}
                href={`#${id}`}
                {...applyStyles(typography.label, standingsStyles.groupLink)}
              >
                {title}
              </a>
            ))}
          </nav>
        ) : null}

        {tables.map((table, index) => (
          <PortalStandingsTable
            // Before hydration the native disclosure controls the rows through CSS.
            showDetails={!hydrated || showDetails}
            groups={groups}
            groupIndex={groupIndexes[index]}
            tableIndex={index}
            target={target}
            headingId={headingId}
            id={`${tableId}-${index}`}
            isSwiss={isSwiss}
            portalRef={portalRef}
            readStandings={readStandings}
            updatedAt={standings.updatedAt}
            share={share}
            // The public contract carries no stage ids: position plus label is the identity.
            key={`${index}:${table.groupLabel ?? ""}`}
            table={table}
          />
        ))}
        <div {...applyStyles(standingsStyles.notes)}>
          <Caption as="p">{t("standings.legend.form")}</Caption>
          <Caption as="p">
            {isSwiss ? t("standings.swiss.tiebreak") : t("standings.tiebreak.league")}
          </Caption>
          <Caption as="p">{t("portal.standings.caption")}</Caption>
        </div>
      </section>
      <PortalStandingsSummaryStrip standings={standings} updated={updated} />
    </div>
  );
}

/** One table: a league or Swiss stage, or one group with its own positions and cut (#359). */
function PortalStandingsTable({
  readStandings,
  updatedAt,
  showDetails,
  groups,
  groupIndex,
  tableIndex,
  target,
  headingId,
  id,
  isSwiss,
  portalRef,
  share,
  table,
}: {
  readonly readStandings?: ReadStandings;
  readonly updatedAt: string | null;
  readonly showDetails: boolean;
  readonly groups: readonly Destination[];
  readonly groupIndex: number | undefined;
  readonly tableIndex: number;
  readonly target: PortalStandingTarget | undefined;
  readonly headingId: string;
  readonly id: string;
  readonly isSwiss: boolean;
  readonly portalRef?: PortalRef;
  readonly share?: PortalShareTarget;
  readonly table: PublicStandingTableDto;
}) {
  const { locale, t } = useI18n();
  const fallbackId = useId();
  const groupHeadingId =
    groupIndex !== undefined && groups.length > 1
      ? (groups[groupIndex]?.id ?? fallbackId)
      : fallbackId;
  const integer = getNumberFormat(locale);
  const signed = getNumberFormat(locale, { signDisplay: "exceptZero" });
  const crest = applyStyles(standingsStyles.crest);
  const cut = publicStandingsCut(table);
  const anchor = table.tableRef ?? table.graphic?.ref;
  const { groupLabel, stageKind } = table;
  const returnRef =
    target?.tableIndex === tableIndex &&
    target.groupLabel === groupLabel &&
    target.stageKind === stageKind
      ? target.teamRef
      : undefined;

  return (
    <div id={anchor ? "table-" + anchor : undefined} {...applyStyles(standingsStyles.groupTable)}>
      {groupIndex !== undefined ? (
        <StandingsGroupHeader
          id={groupHeadingId}
          groups={groups}
          index={groupIndex}
          share={share}
        />
      ) : null}
      <StandingsShareButton {...{ updatedAt, portalRef, readStandings, table }} />
      <Table containerLabelledBy={groupIndex !== undefined ? groupHeadingId : headingId} id={id}>
        <PortalStandingsHeader isSwiss={isSwiss} />
        <TableBody>
          {table.rows.map((row) => {
            const isTarget = !!returnRef && row.teamRef === returnRef;
            const inZone = cut !== null ? row.position <= cut : row.position === 1;
            const isCutBoundary = cut !== null && row.position === cut && cut < table.rows.length;
            return (
              <Fragment key={`${row.position}:${row.teamName}`}>
                <TableRow
                  ref={isTarget ? focusReturningTeam : undefined}
                  tabIndex={isTarget ? -1 : undefined}
                  className={[
                    isTarget && standingsStyles.returnRow,
                    isCutBoundary && standingsStyles.rowAboveCut,
                    isCutBoundary && showDetails && standingsStyles.cutOnDetails,
                  ]}
                >
                  <TableCell className={standingsStyles.positionCell}>
                    {inZone ? (
                      <span aria-hidden="true" {...applyStyles(standingsStyles.zoneBar)} />
                    ) : null}
                    <Score
                      as="span"
                      size="table"
                      {...applyStyles(
                        standingsStyles.positionValue,
                        row.position === 1 && standingsStyles.positionLeader,
                      )}
                    >
                      {integer.format(row.position)}
                    </Score>
                  </TableCell>
                  <TableCell className={standingsStyles.teamCell}>
                    <PortalTeamIdentity
                      className={standingsStyles.teamWrap}
                      from={{ tableIndex, groupLabel, stageKind }}
                      portalRef={portalRef}
                      teamRef={row.teamRef}
                    >
                      <ClubCrestAvatar
                        className={crest.className}
                        imageUrl={null}
                        name={row.teamName}
                        style={crest.style}
                      />
                      <span {...applyStyles(standingsStyles.teamName)}>{row.teamName}</span>
                    </PortalTeamIdentity>
                    {row.withdrawn || (row.byes ?? 0) > 0 ? (
                      <span {...applyStyles(standingsStyles.swissDetail)}>
                        {row.withdrawn ? (
                          <Badge variant="warning">{t("standings.swiss.withdrawn")}</Badge>
                        ) : null}
                        {(row.byes ?? 0) > 0 ? (
                          <Caption as="span">
                            {t("standings.swiss.byes", { count: row.byes ?? 0 })}
                          </Caption>
                        ) : null}
                      </span>
                    ) : null}
                    <PortalFormStrip compact form={row.form} narrow t={t} />
                  </TableCell>
                  <TableCell align="end" className={standingsStyles.figure}>
                    {integer.format(row.played)}
                  </TableCell>
                  {standingsDetailFields.map((field) => (
                    <TableCell key={field} align="end" className={standingsStyles.secondaryCol}>
                      {integer.format(row[field])}
                    </TableCell>
                  ))}
                  <TableCell align="end" className={standingsStyles.figure}>
                    {signed.format(row.goalDifference)}
                  </TableCell>
                  {isSwiss ? (
                    <TableCell align="end" className={standingsStyles.figure}>
                      {row.buchholz !== undefined ? integer.format(row.buchholz) : "—"}
                    </TableCell>
                  ) : null}
                  <TableCell align="end" className={standingsStyles.formCol}>
                    <PortalFormStrip form={row.form} t={t} />
                  </TableCell>
                  <TableCell
                    align="end"
                    className={[standingsStyles.figure, standingsStyles.pointsCell]}
                  >
                    {integer.format(row.points)}{" "}
                    <PortalPointsDeducted points={row.pointsDeducted} />
                  </TableCell>
                </TableRow>
                {showDetails ? (
                  <TableRow
                    className={[
                      standingsStyles.detailRow,
                      isCutBoundary && standingsStyles.rowAboveCut,
                    ]}
                  >
                    <TableCell colSpan={isSwiss ? 7 : 6} className={standingsStyles.detailCell}>
                      <dl aria-label={row.teamName} {...applyStyles(standingsStyles.details)}>
                        {standingsDetailFields.map((field) => (
                          <div key={field} {...applyStyles(standingsStyles.stat)}>
                            <dt {...applyStyles(typography.caption, standingsStyles.statLabel)}>
                              <span aria-hidden="true">{t(`portal.standings.col.${field}`)}</span>
                              <span {...applyStyles(vis.srOnly)}>
                                {t(`portal.standings.col.${field}.full`)}
                              </span>
                            </dt>
                            <dd {...applyStyles(typography.label, standingsStyles.statValue)}>
                              {integer.format(row[field])}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>

      <div {...applyStyles(standingsStyles.legend)}>
        {cut === null ? (
          <span {...applyStyles(typography.caption, standingsStyles.legendItem)}>
            <span aria-hidden="true" {...applyStyles(standingsStyles.legendBar)} />
            {t("standings.legend.leader")}
          </span>
        ) : (
          <>
            <span
              {...applyStyles(
                typography.caption,
                standingsStyles.legendItem,
                standingsStyles.cutNote,
              )}
            >
              <span aria-hidden="true" {...applyStyles(standingsStyles.legendBar)} />
              {table.stageKind === "groups"
                ? t("standings.groupCut", { count: cut })
                : t("standings.playoffCut", { count: cut })}
            </span>
            <span {...applyStyles(typography.caption, standingsStyles.legendItem)}>
              <span aria-hidden="true" {...applyStyles(standingsStyles.legendDash)} />
              {t("portal.standings.cut")}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
