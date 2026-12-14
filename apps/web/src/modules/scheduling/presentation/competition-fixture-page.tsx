"use client";

import { useState } from "react";
import { ENCOUNTER_PERMISSION } from "@futrob/scheduling";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Heading,
  Text,
} from "@futrob/ui";
import emptyFixturesUrl from "@/assets/illustration-pending-fixtures.webp";
import accessUrl from "@/assets/illustration-permissions.webp";
import {
  useCompetitionDraftQuery,
  useCompetitionParticipantsQuery,
} from "@/modules/competitions/presentation/competition-queries.ts";
import { useSwissStandingsFinal } from "@/modules/statistics/presentation/competition-standings/competition-standings-queries.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { fixtureRoundLabel, fixtureStageLabel } from "./competition-fixture-labels.ts";
import { ByeRow, ClosedRow, EncounterRow, UnpairedRound } from "./competition-fixture-rows.tsx";
import {
  isFixtureRefusal,
  useCurrentCompetitionFixture,
  useFixtureCommands,
} from "./competition-fixture-queries.ts";
import {
  competitionFixturePageState,
  type CompetitionFixturePageState,
  type FixtureGenerateAvailability,
} from "./competition-fixture-state.ts";
import type { CompetitionFixtureView } from "./competition-fixture-view.ts";
import { styles } from "./competition-fixture-page.styles.ts";
import { FixtureCalendar, type FixtureCalendarViewKind } from "./fixture-calendar.tsx";
import { FixtureCalendarSkeleton } from "./fixture-calendar-skeleton.tsx";
import { FixtureEditorProvider } from "./fixture-encounter-edit.tsx";
import { FixtureGenerateForm, type FixtureNotice } from "./fixture-generate-form.tsx";
import type { FixtureGenerateContext } from "./fixture-generate-model.ts";
import { SwissRoundActions } from "./swiss-fixture-actions.tsx";
import type { FixtureCommands, SwissFixtureCommands } from "./swiss-fixture-commands.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

type Scope = { readonly organizationId: string; readonly competitionId: string };

const CAPABILITIES = { manageSchedule: ENCOUNTER_PERMISSION.scheduleManage } as const;

export function CompetitionFixtureRoute({ competitionId, organizationId }: Scope) {
  const query = useCurrentCompetitionFixture(organizationId, competitionId);
  const access = useCapabilities({ organizationId, competitionId }, CAPABILITIES);
  const commands = useFixtureCommands(organizationId, competitionId);
  const retry = () => void query.refetch();
  // Generating and replacing both start from the competition and its approved Teams.
  const refused = isFixtureRefusal(query.error);
  const manages = !refused && access.manageSchedule && query.data !== undefined;
  const draft = useCompetitionDraftQuery(organizationId, competitionId, manages);
  const participants = useCompetitionParticipantsQuery(organizationId, competitionId, manages);
  const swissFinal = useSwissStandingsFinal(
    organizationId,
    competitionId,
    manages && query.data?.fixture?.format === "swiss",
  );
  const competition = manages ? draft.data?.competition : undefined;
  const state = competitionFixturePageState({
    data: query.data,
    failed: query.isError,
    refused,
    retry,
    generate:
      competition && participants.data
        ? {
            status: competition.status,
            format: competition.format,
            timeZone: competition.timeZone,
            teamCount: participants.data.participants.filter((entry) => entry.status === "approved")
              .length,
          }
        : null,
    // Over means nothing is left to close or withdraw from; the plan alone cannot tell.
    canManageSwiss: access.manageSchedule && !swissFinal,
    canEdit: access.manageSchedule,
  });
  return (
    <CompetitionFixturePageView
      commands={commands}
      competitionId={competitionId}
      organizationId={organizationId}
      state={state}
    />
  );
}

export function CompetitionFixturePageView({
  commands,
  competitionId,
  initialView,
  now,
  organizationId,
  state,
}: Scope & {
  readonly commands?: FixtureCommands;
  readonly initialView?: FixtureCalendarViewKind;
  readonly now?: Date;
  readonly state: CompetitionFixturePageState;
}) {
  const { locale, t } = useI18n();
  const [openedAt] = useState(() => new Date());
  // Page-level: a generated fixture swaps the form for the list, and the outcome must survive it.
  const [notice, setNotice] = useState<FixtureNotice | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const editor =
    state.kind === "ready" && state.canEdit && commands
      ? { view: state.view, commands, onNotice: setNotice }
      : null;
  return (
    <PageScaffold page="competition.fixture" width="wide">
      {notice ? (
        <div role="status" {...applyStyles(styles.notice)}>
          <Alert variant={notice.tone}>
            <AlertDescription>{notice.text}</AlertDescription>
          </Alert>
        </div>
      ) : null}
      {(() => {
        switch (state.kind) {
          case "loading":
            return <FixtureCalendarSkeleton />;
          case "error":
            return <RetryAlert message={t("fixture.error")} retry={state.retry} t={t} />;
          case "not_found":
            return (
              <EmptyState>
                <EmptyStateIcon>
                  <img alt="" data-outline="none" decoding="async" loading="lazy" src={accessUrl} />
                </EmptyStateIcon>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("fixture.notFound.title")}</EmptyStateTitle>
                  <EmptyStateDescription>{t("fixture.notFound.description")}</EmptyStateDescription>
                </EmptyStateCopy>
              </EmptyState>
            );
          case "empty":
            return (
              <div {...applyStyles(styles.stack)}>
                {state.refreshFailed ? (
                  <RetryAlert message={t("fixture.refreshError")} retry={state.retry} t={t} />
                ) : null}
                {state.generate?.kind === "ready" && commands ? (
                  <FixtureGenerateForm
                    commands={commands}
                    context={state.generate.context}
                    onNotice={setNotice}
                    organizationId={organizationId}
                  />
                ) : (
                  <EmptyState>
                    <EmptyStateIcon>
                      <img
                        alt=""
                        data-outline="none"
                        decoding="async"
                        loading="lazy"
                        src={emptyFixturesUrl}
                      />
                    </EmptyStateIcon>
                    <EmptyStateCopy>
                      <EmptyStateTitle>{t("fixture.empty.title")}</EmptyStateTitle>
                      <EmptyStateDescription>
                        {emptyDescription(state.generate, t)}
                      </EmptyStateDescription>
                    </EmptyStateCopy>
                  </EmptyState>
                )}
              </div>
            );
          case "ready":
            return (
              <div {...applyStyles(styles.stack)}>
                {state.regenerate && commands ? (
                  <FixtureRegenerate
                    commands={commands}
                    context={state.regenerate}
                    onNotice={setNotice}
                    open={regenerating}
                    organizationId={organizationId}
                    setOpen={setRegenerating}
                  />
                ) : null}
                <FixtureEditorProvider editor={editor}>
                  {state.view.swiss ? (
                    <FixtureList
                      commands={state.canManageSwiss ? commands : undefined}
                      competitionId={competitionId}
                      locale={locale}
                      onNotice={setNotice}
                      organizationId={organizationId}
                      refreshFailed={state.refreshFailed}
                      retry={state.retry}
                      t={t}
                      view={state.view}
                    />
                  ) : (
                    <FixtureCalendar
                      competitionId={competitionId}
                      organizationId={organizationId}
                      initialView={initialView}
                      now={now ?? openedAt}
                      refreshFailed={state.refreshFailed}
                      retry={state.retry}
                      view={state.view}
                    />
                  )}
                </FixtureEditorProvider>
              </div>
            );
          default: {
            const exhaustive: never = state;
            return exhaustive;
          }
        }
      })()}
    </PageScaffold>
  );
}

function emptyDescription(generate: FixtureGenerateAvailability | null, t: Translator): string {
  switch (generate?.kind) {
    case "unpublished":
      return t("fixture.generate.notPublished");
    case "closed":
      return t("fixture.generate.closed");
    case "needTeams":
      return t("fixture.generate.needTeams", { count: generate.minimum });
    // A ready competition shows the form instead; a reader learns only that none exists yet.
    case "ready":
    case undefined:
      return t("fixture.empty.description");
  }
}

/** Replacing a calendar starts behind a button; the form asks again before it overwrites. */
function FixtureRegenerate({
  commands,
  context,
  onNotice,
  open,
  organizationId,
  setOpen,
}: {
  readonly commands: FixtureCommands;
  readonly context: FixtureGenerateContext;
  readonly onNotice: (notice: FixtureNotice) => void;
  readonly open: boolean;
  readonly organizationId: string;
  readonly setOpen: (open: boolean) => void;
}) {
  const { t } = useI18n();
  if (!open) {
    return (
      <div {...applyStyles(styles.generateActions)}>
        <Button onClick={() => setOpen(true)} type="button" variant="outline">
          {t("fixture.regenerate.trigger")}
        </Button>
      </div>
    );
  }
  return (
    <FixtureGenerateForm
      commands={commands}
      context={context}
      onCancel={() => setOpen(false)}
      onNotice={(notice) => {
        onNotice(notice);
        setOpen(false);
      }}
      organizationId={organizationId}
    />
  );
}

function FixtureList({
  commands,
  competitionId,
  locale,
  onNotice,
  organizationId,
  refreshFailed,
  retry,
  t,
  view,
}: Scope & {
  readonly commands: SwissFixtureCommands | undefined;
  readonly locale: string;
  readonly onNotice: (notice: FixtureNotice) => void;
  readonly refreshFailed: boolean;
  readonly retry: () => void;
  readonly t: Translator;
  readonly view: CompetitionFixtureView;
}) {
  const kickoff = getDateTimeFormat(locale, {
    timeZone: view.timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <div {...applyStyles(styles.stack)}>
      {refreshFailed ? (
        <RetryAlert message={t("fixture.refreshError")} retry={retry} t={t} />
      ) : null}
      <Caption as="p">{t("fixture.timeZone", { zone: view.timeZone })}</Caption>
      {view.swiss ? (
        <div {...applyStyles(styles.swissSummary)}>
          <Text look="label">
            {t("fixture.swiss.progress", {
              paired: view.swiss.roundsPaired,
              total: view.swiss.roundsTotal,
            })}
          </Text>
          {view.swiss.withdrawn.length > 0 ? (
            <Caption as="p">
              {t("fixture.swiss.withdrawn", {
                teams: view.swiss.withdrawn
                  .map((team) => team.name ?? t("fixture.side.unknownTeam"))
                  .join(", "),
              })}
            </Caption>
          ) : null}
        </div>
      ) : null}
      {view.stages.map((stage) => (
        <section key={stage.id} aria-labelledby={stage.id} {...applyStyles(styles.stage)}>
          <Heading as="h2" id={stage.id}>
            {fixtureStageLabel(stage.kind, t)}
          </Heading>
          {stage.rounds.map((round) => (
            <section key={round.id} aria-labelledby={round.id} {...applyStyles(styles.round)}>
              <div {...applyStyles(styles.roundHeader)}>
                <Heading as="h3" id={round.id}>
                  {fixtureRoundLabel(round.name, t)}
                </Heading>
                {commands && view.swiss && round.number === view.swiss.currentRoundNumber ? (
                  <SwissRoundActions
                    canClose={round.encounters.some((encounter) => encounter.kind === "match")}
                    commands={commands}
                    onNotice={onNotice}
                    organizationId={organizationId}
                    roundNumber={round.number}
                    swiss={view.swiss}
                  />
                ) : null}
              </div>
              {view.swiss && round.encounters.length === 0 ? (
                <UnpairedRound kickoff={kickoff} round={round} t={t} />
              ) : (
                <ol {...applyStyles(styles.list)}>
                  {round.encounters.map((encounter) => (
                    <li key={encounter.id}>
                      {encounter.kind === "bye" ? (
                        <ByeRow encounter={encounter} t={t} />
                      ) : encounter.kind === "closed" ? (
                        <ClosedRow encounter={encounter} kickoff={kickoff} t={t} />
                      ) : (
                        <EncounterRow
                          competitionId={competitionId}
                          encounter={encounter}
                          kickoff={kickoff}
                          organizationId={organizationId}
                          t={t}
                        />
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          ))}
        </section>
      ))}
    </div>
  );
}
