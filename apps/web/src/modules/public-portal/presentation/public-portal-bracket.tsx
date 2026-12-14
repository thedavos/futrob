import { useRef, useState } from "react";
import { useHydrated } from "@tanstack/react-router";
import { CalendarBlankIcon, ClockIcon, SealCheckIcon } from "@phosphor-icons/react";
import type {
  CompetitionFormatDto,
  GetPublicBracketResponse,
  PublicCompetitionStatusDto,
} from "@futrob/api-contracts";
import { applyStyles, Badge, Caption, Heading, Tabs, TabsContent } from "@futrob/ui";
import pendingBracketUrl from "@/assets/illustration-pending-bracket.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { BracketViewport, focusBracketItem } from "./public-portal-bracket-viewport.tsx";
import { PublicBracketCanvas } from "./public-portal-bracket-canvas.tsx";
import { BracketNavigation } from "./public-portal-bracket-navigation.tsx";
import { BracketDetails } from "./public-portal-bracket-details.tsx";
import { BracketPath } from "./public-portal-bracket-match.tsx";
import { PublicBracketList } from "./public-portal-bracket-list.tsx";
import {
  layoutPublicBracketStage,
  publicBracketMatchesTeam,
  publicBracketStatusCounts,
  publicBracketTeamNames,
} from "./public-portal-bracket-model.ts";
import { hasBracket, type PortalRef } from "./public-portal-model.ts";
import { PortalEmptySection } from "./public-portal-empty-section.tsx";
import { bracketStyles } from "./public-portal-bracket.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

type Bracket = NonNullable<GetPublicBracketResponse["bracket"]>;
type BracketSelection = {
  readonly team?: string;
  readonly view?: "list";
};

export function PortalBracketView({
  bracket,
  format,
  portalRef,
  status,
  championName = null,
  selection,
  onSelectionChange,
}: {
  readonly championName?: string | null;
  readonly selection?: BracketSelection;
  readonly onSelectionChange?: (selection: BracketSelection) => void;
  readonly bracket: Bracket | null;
  readonly format: CompetitionFormatDto;
  readonly portalRef?: PortalRef;
  readonly status?: PublicCompetitionStatusDto;
}) {
  const { locale, t } = useI18n();
  const teamSelect = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLButtonElement>(null);
  const featuredCard = useRef<HTMLButtonElement>(null);
  const hydrated = useHydrated();
  const [localSelection, setLocalSelection] = useState<BracketSelection>({});
  const { team, view } = selection ?? localSelection;
  const change = onSelectionChange ?? setLocalSelection;

  const applicable = hasBracket(format);
  const layouts = applicable
    ? bracket?.stages.map(layoutPublicBracketStage).filter((stage) => stage.nodes.length > 0)
    : undefined;
  if (!bracket || !layouts?.length) {
    const finishedWithoutDraw = applicable && status === "finished";
    const showCalendar = format === "knockout";
    const title = applicable
      ? "portal.bracket.empty.pending"
      : "portal.bracket.empty.notApplicable";
    return (
      <PortalEmptySection
        title={t(finishedWithoutDraw ? "portal.bracket.empty.finished" : title)}
        description={finishedWithoutDraw ? undefined : t(`portal.bracket.empty.${format}`)}
        illustration={pendingBracketUrl}
        portalRef={portalRef}
        destination={showCalendar ? "calendar" : "standings"}
        label={t(showCalendar ? "portal.viewCalendar" : "portal.viewTable")}
        detail={t(`competitionRules.format.${format}`)}
      />
    );
  }

  const teamOptions = publicBracketTeamNames(bracket, locale);
  const activeTeam = team && teamOptions.includes(team) ? team : null;
  const counts = publicBracketStatusCounts(layouts);
  // Only concrete assignments belong to the team's path. A winner slot is not a prediction.
  const path = activeTeam
    ? layouts
        .flatMap((stage) =>
          stage.nodes
            .filter((node) => publicBracketMatchesTeam(node.encounter, activeTeam))
            .map((node) => ({ stage: stage.kind, node })),
        )
        .reverse()
    : [];
  const latest = path[0];
  const dayFormat = getDateTimeFormat(locale, {
    timeZone: bracket.timeZone,
    day: "numeric",
    month: "short",
  });
  const statusBadges = !activeTeam && (
    <ul aria-label={t("bracket.summary.label")} {...applyStyles(bracketStyles.summary)}>
      {counts.official > 0 ? (
        <li>
          <Badge variant="approved">
            <SealCheckIcon aria-hidden="true" />
            {t("bracket.summary.official", { count: counts.official })}
          </Badge>
        </li>
      ) : null}
      {counts.awaiting > 0 ? (
        <li>
          <Badge variant="warning">
            <ClockIcon aria-hidden="true" />
            {t("bracket.summary.awaiting", { count: counts.awaiting })}
          </Badge>
        </li>
      ) : null}
      {counts.upcoming > 0 ? (
        <li>
          <Badge variant="neutral">
            <CalendarBlankIcon aria-hidden="true" />
            {t("bracket.summary.upcoming", { count: counts.upcoming })}
          </Badge>
        </li>
      ) : null}
    </ul>
  );

  return (
    <div {...applyStyles(bracketStyles.stack)}>
      <Tabs
        className={bracketStyles.tabs}
        onValueChange={(value) => {
          change({ team: activeTeam ?? undefined, view: value === "list" ? "list" : undefined });
        }}
        value={view ?? "canvas"}
        variant="pills"
      >
        <BracketNavigation
          team={activeTeam}
          teams={teamOptions}
          view={view}
          tieCount={path.length}
          teamSelect={teamSelect}
          onTeamChange={(team) => change({ view, team })}
        >
          {statusBadges}
        </BracketNavigation>

        {team && !activeTeam ? (
          <Caption as="p" role="status">
            {t("portal.bracket.missingTeam")}
          </Caption>
        ) : null}
        <BracketDetails
          championName={championName}
          stages={layouts}
          timeZone={bracket.timeZone}
          teamName={activeTeam}
          onFollow={(team) => {
            change({ team, view });
            teamSelect.current?.focus();
            teamSelect.current?.scrollIntoView({ block: "center" });
          }}
        >
          <TabsContent
            role={hydrated ? "tabpanel" : "region"}
            className={bracketStyles.panel}
            value="canvas"
            aria-label={t("bracket.views.canvas")}
          >
            {latest ? (
              <BracketPath
                entries={[latest]}
                timeZone={bracket.timeZone}
                jump={
                  hydrated
                    ? { ref: summary, onClick: () => focusBracketItem(featuredCard.current) }
                    : undefined
                }
              />
            ) : null}
            {layouts.map((stage) => {
              const stageLabel = t(`portal.bracket.stage.${stage.kind}`);
              return (
                <section key={stage.kind} {...applyStyles(bracketStyles.stage)}>
                  <div {...applyStyles(bracketStyles.stageHeader)}>
                    <Heading as="h2">{stageLabel}</Heading>
                    <Caption as="p">
                      {t("portal.header.timeZone", { zone: bracket.timeZone })}
                    </Caption>
                  </div>
                  <BracketViewport
                    stage={stage}
                    teamName={activeTeam}
                    onBackToSummary={latest ? () => focusBracketItem(summary.current) : undefined}
                    targetX={path.find((entry) => entry.stage === stage.kind)?.node.x}
                  >
                    <PublicBracketCanvas
                      featured={latest ? { node: latest.node, ref: featuredCard } : undefined}
                      championName={stage === layouts.at(-1) ? championName : null}
                      dayFormat={dayFormat}
                      locale={locale}
                      stage={stage}
                      t={t}
                      teamName={activeTeam}
                      timeZone={bracket.timeZone}
                    />
                  </BracketViewport>
                  <ul aria-label={t("bracket.facts")} {...applyStyles(bracketStyles.facts)}>
                    <li>
                      <Badge>
                        {stage.columns.length === 1
                          ? t("bracket.rounds.one")
                          : t("bracket.rounds.other", { count: stage.columns.length })}
                      </Badge>
                    </li>
                    <li>
                      <Badge>
                        {stage.encounterCount === 1
                          ? t("bracket.encounters.one")
                          : t("bracket.encounters.other", { count: stage.encounterCount })}
                      </Badge>
                    </li>
                    {stage.byeCount > 0 ? (
                      <li>
                        <Badge>
                          {stage.byeCount === 1
                            ? t("bracket.byes.one")
                            : t("bracket.byes.other", { count: stage.byeCount })}
                        </Badge>
                      </li>
                    ) : null}
                    {stage.twoLegCount > 0 ? (
                      <li>
                        <Badge>{t("bracket.twoLegs")}</Badge>
                      </li>
                    ) : null}
                  </ul>
                </section>
              );
            })}
          </TabsContent>

          <TabsContent
            role={hydrated ? "tabpanel" : "region"}
            className={bracketStyles.panel}
            value="list"
            aria-label={t("bracket.views.list")}
          >
            {activeTeam ? (
              <BracketPath list entries={path} timeZone={bracket.timeZone} />
            ) : (
              layouts.map((stage) => (
                <section key={stage.kind} {...applyStyles(bracketStyles.stage)}>
                  <div {...applyStyles(bracketStyles.stageHeader)}>
                    <Heading as="h2">{t(`portal.bracket.stage.${stage.kind}`)}</Heading>
                    <Caption as="p">
                      {t("portal.header.timeZone", { zone: bracket.timeZone })}
                    </Caption>
                  </div>
                  <PublicBracketList
                    championName={stage === layouts.at(-1) ? championName : null}
                    stage={stage}
                    timeZone={bracket.timeZone}
                  />
                </section>
              ))
            )}
          </TabsContent>
        </BracketDetails>
      </Tabs>
    </div>
  );
}
