import { CalendarBlankIcon, ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { ENCOUNTER_PERMISSION } from "@futrob/scheduling";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
} from "@futrob/ui";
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
import { styles } from "./competition-fixture-page.styles.ts";
import { FixtureCalendar, type FixtureCalendarViewKind } from "./fixture-calendar.tsx";
import { FixtureCalendarSkeleton } from "./fixture-calendar-skeleton.tsx";
import { FixtureEditorProvider } from "./fixture-encounter-edit.tsx";
import { FixtureGenerateForm, type FixtureNotice } from "./fixture-generate-form.tsx";
import { SwissStage } from "./swiss-fixture-stage.tsx";
import type { FixtureCommands } from "./swiss-fixture-commands.ts";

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
      competitionName={competition?.name}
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
  competitionName,
  now,
  organizationId,
  state,
}: Scope & {
  readonly commands?: FixtureCommands;
  readonly competitionName?: string;
  readonly initialView?: FixtureCalendarViewKind;
  readonly now?: Date;
  readonly state: CompetitionFixturePageState;
}) {
  const { t } = useI18n();
  const swiss = state.kind === "ready" ? state.view.swiss : null;
  const [openedAt] = useState(() => new Date());
  // Page-level: a generated fixture swaps the form for the list, and the outcome must survive it.
  const [notice, setNotice] = useState<FixtureNotice | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const editor =
    state.kind === "ready" && state.canEdit && commands
      ? { view: state.view, competitionName, commands, onNotice: setNotice }
      : null;
  return (
    <PageScaffold
      page="competition.fixture"
      width="wide"
      hideSubtitle={!!swiss}
      actions={
        state.kind === "ready" && state.regenerate && commands && !regenerating ? (
          <Button
            dense
            variant="outline"
            className={styles.regenerate}
            aria-label={t("fixture.regenerate.trigger")}
            onClick={() => setRegenerating(true)}
          >
            <ArrowsClockwiseIcon aria-hidden="true" />
            <span {...applyStyles(styles.regenerateLabel)}>{t("fixture.regenerate.trigger")}</span>
          </Button>
        ) : null
      }
    >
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
                  <EmptyState visual={CalendarBlankIcon}>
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
                {state.regenerate && commands && regenerating ? (
                  <FixtureGenerateForm
                    commands={commands}
                    context={state.regenerate}
                    onCancel={() => setRegenerating(false)}
                    onNotice={(message) => {
                      setNotice(message);
                      setRegenerating(false);
                    }}
                    organizationId={organizationId}
                  />
                ) : null}
                <FixtureEditorProvider editor={editor}>
                  {swiss ? (
                    <>
                      {state.refreshFailed && (
                        <RetryAlert message={t("fixture.refreshError")} retry={state.retry} t={t} />
                      )}
                      {state.view.stages.map((stage) => (
                        <SwissStage
                          key={stage.id}
                          commands={state.canManageSwiss ? commands : undefined}
                          competitionId={competitionId}
                          onNotice={setNotice}
                          organizationId={organizationId}
                          stage={stage}
                          swiss={swiss}
                          timeZone={state.view.timeZone}
                        />
                      ))}
                    </>
                  ) : (
                    <FixtureCalendar
                      competitionId={competitionId}
                      organizationId={organizationId}
                      initialView={initialView}
                      competitionName={competitionName}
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
