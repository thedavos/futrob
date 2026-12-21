import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { useId } from "react";
import {
  ClockIcon,
  ListBulletsIcon,
  SealCheckIcon,
  CalendarBlankIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  PageHeaderTitle,
  Button,
  Caption,
  Heading,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  vis,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { fixtureStageLabel } from "../competition-fixture-labels.ts";
import type { FixtureTieCommands } from "../fixture-tie-commands.ts";
import { BracketTieBanner } from "./bracket-tie-banner.tsx";
import { FixtureTiePanel } from "../fixture-tie-panel.tsx";
import type { FixtureTie } from "../fixture-ties.ts";
import { BracketCanvas } from "./bracket-canvas.tsx";
import { BracketList } from "./bracket-list.tsx";
import {
  bracketTeamOptions,
  matchesTeam,
  type BracketStageLayout,
  type BracketTeamOption,
  type BracketView,
} from "./bracket-model.ts";
import type {
  Formatters,
  Scope,
  StageProps,
  TeamFilter,
  ViewModeControl,
} from "./bracket-page-shared.ts";
import {
  bracketChampionName,
  bracketStatusCounts,
  type BracketResults,
} from "./bracket-results.ts";
import { styles } from "./bracket-page.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

const ALL_TEAMS = "all";

type ContentProps = TeamFilter &
  ViewModeControl & {
    readonly bracket: BracketView;
    readonly fixturePlanId: string;
    readonly ties: readonly FixtureTie[];
    readonly tieCommands?: FixtureTieCommands;
    readonly locale: string;
    readonly refreshFailed: boolean;
    readonly retry: () => void;
    readonly results: BracketResults;
    /** The Encounter list failed for a reason a retry may fix; the draw still shows. */
    readonly resultsFailed: boolean;
    readonly retryResults: () => void;
    readonly scope: Scope;
    readonly t: Translator;
  };

export function BracketContent({
  bracket,
  fixturePlanId,
  ties,
  tieCommands,
  locale,
  onTeamChange,
  onViewChange,
  refreshFailed,
  results,
  resultsFailed,
  retry,
  retryResults,
  scope,
  t,
  teamId,
  view,
}: ContentProps) {
  const options = bracketTeamOptions(bracket, locale);
  // A Team from an old link that the draw no longer places highlights nothing; ignore it.
  const activeTeam = options.find((option) => option.teamId === teamId) ?? null;
  const formatters: Formatters = {
    kickoff: getDateTimeFormat(locale, {
      timeZone: bracket.timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }),
    day: getDateTimeFormat(locale, {
      timeZone: bracket.timeZone,
      day: "numeric",
      month: "short",
    }),
  };
  const nodes = bracket.stages.flatMap((stage) => stage.nodes);
  const highlighted = nodes.filter((node) =>
    matchesTeam(node.encounter, activeTeam?.teamId ?? null),
  ).length;
  const stageProps = {
    formatters,
    results,
    scope,
    t,
    teamId: activeTeam?.teamId ?? null,
  };

  const counts = results ? bracketStatusCounts(bracket, results) : null;
  const total = counts ? counts.official + counts.awaiting_result + counts.upcoming : 0;
  const single = bracket.stages.length === 1 ? bracket.stages[0] : null;
  return (
    <main {...applyStyles(styles.stack)}>
      <header {...applyStyles(styles.toolbar)}>
        <div>
          <PageHeaderTitle>{t("pages.competition.bracket.title")}</PageHeaderTitle>
          {single && <StageFacts stage={single} t={t} />}
        </div>
        {counts && total > 0 && (
          <div {...applyStyles(styles.progress)}>
            <Caption as="p">{t("bracket.progress", { count: counts.official, total })}</Caption>
            <div aria-hidden {...applyStyles(styles.track, total > 30 && styles.continuous)}>
              {Array.from({ length: total }, (_, index) => (
                <span
                  key={index}
                  {...applyStyles(
                    styles.segment,
                    index < counts.official
                      ? styles.complete
                      : index < counts.official + counts.awaiting_result && styles.awaiting,
                  )}
                />
              ))}
            </div>
          </div>
        )}
      </header>
      {refreshFailed ? (
        <RetryAlert message={t("bracket.refreshError")} retry={retry} t={t} />
      ) : null}
      {resultsFailed ? (
        <RetryAlert message={t("bracket.resultsError")} retry={retryResults} t={t} />
      ) : null}
      <FixtureTiePanel
        renderPending={(tie, action) => (
          <BracketTieBanner
            tie={tie}
            encounter={nodes.find((node) => node.encounter.id === tie.encounterId)?.encounter}
            t={t}
          >
            {action}
          </BracketTieBanner>
        )}
        commands={tieCommands}
        fixturePlanId={fixturePlanId}
        ties={ties}
      />
      <Tabs
        className={styles.tabs}
        onValueChange={(value) => {
          if (value === "canvas" || value === "list") onViewChange(value);
        }}
        value={view}
        variant="pills"
      >
        <div {...applyStyles(styles.toolbar)}>
          <div {...applyStyles(styles.toolbarStart)}>
            <TabsList aria-label={t("bracket.views.label")}>
              <TabsTrigger value="canvas">
                <TreeStructureIcon aria-hidden="true" />
                {t("bracket.views.canvas")}
              </TabsTrigger>
              <TabsTrigger value="list">
                <ListBulletsIcon aria-hidden="true" />
                {t("bracket.views.list")}
              </TabsTrigger>
            </TabsList>
          </div>
          {options.length > 1 ? (
            <TeamSelect active={activeTeam} onTeamChange={onTeamChange} options={options} t={t} />
          ) : null}
        </div>
        {activeTeam && (
          <div {...applyStyles(styles.filterSummary)}>
            <Text aria-live="polite" as="p" look="caption" tone="muted">
              {t("bracket.filter.summary", { shown: highlighted, total: nodes.length })}
            </Text>
            <Button dense onClick={() => onTeamChange(null)} variant="ghost">
              {t("bracket.filter.clear")}
            </Button>
          </div>
        )}
        <TabsContent value="canvas" {...applyStyles(styles.panel)}>
          {bracket.stages.map((stage) => (
            <BracketStage
              showFacts={!single}
              key={stage.id}
              mode="canvas"
              stage={stage}
              {...stageProps}
            />
          ))}
        </TabsContent>
        <TabsContent value="list" {...applyStyles(styles.panel)}>
          {bracket.stages.map((stage) => (
            <BracketStage
              showFacts={!single}
              key={stage.id}
              mode="list"
              stage={stage}
              {...stageProps}
            />
          ))}
        </TabsContent>
      </Tabs>
      <footer {...applyStyles(styles.footer)}>
        {counts && (
          <ul aria-label={t("bracket.summary.label")} {...applyStyles(styles.summary)}>
            <li {...applyStyles(styles.status)}>
              <SealCheckIcon size={14} aria-hidden />
              {t("bracket.summary.official", { count: counts.official })}
            </li>
            {counts.awaiting_result > 0 && (
              <li {...applyStyles(styles.status)}>
                <ClockIcon size={14} aria-hidden />
                {t("bracket.summary.awaiting", { count: counts.awaiting_result })}
              </li>
            )}
            {counts.upcoming > 0 && (
              <li {...applyStyles(styles.status)}>
                <CalendarBlankIcon size={14} aria-hidden />
                {t("bracket.summary.upcoming", { count: counts.upcoming })}
              </li>
            )}
          </ul>
        )}
        <Caption as="p">{t("fixture.timeZone", { zone: bracket.timeZone })}</Caption>
      </footer>
    </main>
  );
}

function StageFacts({ stage, t }: Pick<StageProps, "stage" | "t">) {
  const rounds = stage.columns.length;
  const facts = [
    fixtureStageLabel(stage.kind, t),
    rounds === 1 ? t("bracket.rounds.one") : t("bracket.rounds.other", { count: rounds }),
    stage.byeCount > 0 &&
      (stage.byeCount === 1
        ? t("bracket.byes.one")
        : t("bracket.byes.other", { count: stage.byeCount })),
    stage.twoLegCount > 0 && t("bracket.twoLegs"),
  ].filter(Boolean);
  return (
    <Caption as="p">
      {facts.map((fact, n) => (
        <span key={String(fact)}>
          {n > 0 ? " · " : ""}
          <span>{fact}</span>
        </span>
      ))}
    </Caption>
  );
}

function TeamSelect({
  active,
  onTeamChange,
  options,
  t,
}: {
  readonly active: BracketTeamOption | null;
  readonly onTeamChange: (teamId: string | null) => void;
  readonly options: readonly BracketTeamOption[];
  readonly t: Translator;
}) {
  const id = useId();
  const allLabel = t("bracket.filter.allTeams");
  return (
    <div {...applyStyles(styles.filter)}>
      <label htmlFor={id} {...applyStyles(vis.srOnly)}>
        {t("bracket.filter.team")}
      </label>
      <OptionSelect
        items={[
          { label: allLabel, value: ALL_TEAMS },
          ...options.map((option) => ({ label: option.name, value: option.teamId })),
        ]}
        onValueChange={(value) => onTeamChange(!value || value === ALL_TEAMS ? null : value)}
        value={active?.teamId ?? ALL_TEAMS}
        dense
        className={styles.filterTrigger}
        id={id}
        teamOptions
        allTeamsValue={ALL_TEAMS}
      >
        <span {...applyStyles(styles.selectLabel)}>
          {active?.name ?? (
            <>
              <span {...applyStyles(styles.allTeams)}>{allLabel}</span>
              <span {...applyStyles(styles.shortTeams)}>{t("bracket.filter.short")}</span>
            </>
          )}
        </span>
      </OptionSelect>
    </div>
  );
}

function BracketStage({
  mode,
  showFacts,
  ...props
}: Omit<StageProps, "stage"> & {
  readonly showFacts: boolean;
  readonly mode: "canvas" | "list";
  readonly stage: BracketStageLayout;
}) {
  const { stage, t } = props;
  const headingId = useId();
  const hintId = useId();
  const stageLabel = fixtureStageLabel(stage.kind, t);
  return (
    <section aria-labelledby={headingId} {...applyStyles(styles.stage)}>
      <Heading as="h2" id={headingId} className={vis.srOnly}>
        {stageLabel}
      </Heading>
      {showFacts && <StageFacts stage={stage} t={t} />}
      {mode === "list" ? (
        <BracketList championName={bracketChampionName(stage, props.results)} {...props} />
      ) : (
        <>
          <Caption as="p" className={vis.srOnly} id={hintId}>
            {t("bracket.hint")}
          </Caption>
          {stage.unlinkedWinnerCount > 0 ? (
            <Caption as="p">
              {stage.unlinkedWinnerCount === 1
                ? t("bracket.unlinked.one")
                : t("bracket.unlinked.other", { count: stage.unlinkedWinnerCount })}
            </Caption>
          ) : null}
          {/* Keyboard users scroll the draw by focusing it; every card inside is a link too. */}
          <div
            aria-describedby={hintId}
            aria-label={t("bracket.canvasLabel", { stage: stageLabel })}
            role="region"
            tabIndex={0}
            {...applyStyles(styles.scroller)}
          >
            <BracketCanvas
              key={props.teamId}
              championName={bracketChampionName(stage, props.results)}
              {...props}
            />
          </div>
        </>
      )}
    </section>
  );
}
