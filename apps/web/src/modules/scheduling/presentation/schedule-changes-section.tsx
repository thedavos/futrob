import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type {
  AcceptScheduleChangeProposalRequest,
  CounterScheduleChangeProposalRequest,
  CreateScheduleChangeRequestBody,
  EncounterViewDto,
  RejectScheduleChangeProposalRequest,
  ResolveScheduleChangeRequestBody,
  ScheduleChangeCreationOptionsDto,
  ScheduleChangeRequestDto,
} from "@futrob/api-contracts";
import { CalendarBlankIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Caption, SectionTitle, Skeleton, Text } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { isPendingScheduleChange, scheduleChangeCreationBlocks } from "@futrob/sdk";
import { ScheduleChangeCreateForm } from "./schedule-change-create-form.tsx";
import type { WalkoverToRecord } from "./schedule-change-history.tsx";
import { ScheduleChangeRequestItem } from "./schedule-change-request-item.tsx";
import { styles } from "./schedule-changes.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export type ResolveScheduleChange = (
  requestId: string,
  input: ResolveScheduleChangeRequestBody,
) => Promise<void>;

export interface ProposalTarget {
  readonly requestId: string;
  readonly proposalId: string;
}

/** Every command rereads the Encounter, the list, competitions and the next Encounter. */
export interface ScheduleChangeCommands {
  readonly create: (body: CreateScheduleChangeRequestBody) => Promise<ScheduleChangeRequestDto>;
  readonly accept: (
    target: ProposalTarget,
    body: AcceptScheduleChangeProposalRequest,
  ) => Promise<void>;
  readonly reject: (
    target: ProposalTarget,
    body: RejectScheduleChangeProposalRequest,
  ) => Promise<void>;
  readonly counter: (
    target: ProposalTarget,
    body: CounterScheduleChangeProposalRequest,
  ) => Promise<void>;
  readonly resolve: ResolveScheduleChange;
}

export type ScheduleChangesState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      readonly requests: readonly ScheduleChangeRequestDto[];
      readonly creation: ScheduleChangeCreationOptionsDto;
      readonly refreshing: boolean;
      readonly refreshFailed: boolean;
      readonly refresh: () => void;
      readonly commands: ScheduleChangeCommands;
    };

export function ScheduleChangesSection({
  operator = false,
  onRecordWalkover,
  state,
  view,
}: {
  /** Set only for an actor who approves results; opens the administrative result (#356). */
  readonly operator?: boolean;
  readonly onRecordWalkover?: (walkover: WalkoverToRecord) => void;
  readonly state: ScheduleChangesState;
  readonly view: EncounterViewDto;
}) {
  const { locale, t } = useI18n();
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<{
    message: string;
    submitted?: Pick<ScheduleChangeRequestDto, "id" | "version">;
  } | null>(null);
  const protectionId = useId();
  const createTrigger = useRef<HTMLButtonElement>(null);
  const createHeading = useRef<HTMLHeadingElement>(null);
  const sectionTitle = useRef<HTMLHeadingElement>(null);
  const format = getDateTimeFormat(locale, {
    timeZone: view.competition.timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });
  const teamName = (id: string) =>
    id === view.home.teamId ? view.home.name : id === view.away.teamId ? view.away.name : id;
  const blocks = state.kind === "ready" ? scheduleChangeCreationBlocks(state.creation) : [];
  const canCreate = state.kind === "ready" && blocks.length === 0;
  const protectedResult =
    state.kind === "ready" &&
    !state.refreshFailed &&
    blocks.some((block) => block.reason === "result_protected");
  const status =
    !announcement?.submitted ||
    (state.kind === "ready" &&
      !state.refreshFailed &&
      isPendingScheduleChange(state.requests, announcement.submitted))
      ? announcement?.message
      : undefined;
  const formOpen = creating && canCreate;

  function openCreate() {
    setNotice(null);
    setAnnouncement(null);
    flushSync(() => setCreating(true));
    createHeading.current?.focus();
  }
  function cancelCreate() {
    setCreating(false);
    createTrigger.current?.focus();
  }

  const actions =
    state.kind === "ready" ? (
      <div {...applyStyles(styles.actions)}>
        {canCreate || protectedResult ? (
          <Button
            variant={operator ? "outline" : "default"}
            ref={createTrigger}
            disabled={!canCreate}
            aria-describedby={protectedResult ? protectionId : undefined}
            aria-expanded={canCreate ? formOpen : undefined}
            onClick={canCreate ? (formOpen ? cancelCreate : openCreate) : undefined}
          >
            {t("reschedule.create.open")}
          </Button>
        ) : null}
        <Button
          variant={operator ? "ghost" : "outline"}
          disabled={state.refreshing}
          onClick={state.refresh}
        >
          {t("reschedule.refresh")}
        </Button>
      </div>
    ) : null;
  return (
    <section aria-labelledby="encounter-rescheduling" {...applyStyles(styles.section)}>
      {operator && state.kind === "ready" && (
        <>
          <div {...applyStyles(styles.header)}>
            <SectionTitle>{t("encounter.compare.scheduled")}</SectionTitle>
            <Caption>{t("reschedule.zone", { zone: view.competition.timeZone })}</Caption>
          </div>
          <div {...applyStyles(styles.dates)}>
            {view.officialMatches.map((match) => (
              <div key={match.officialSlot} {...applyStyles(styles.date)}>
                <span {...applyStyles(styles.calendar)}>
                  <CalendarBlankIcon size={18} aria-hidden />
                  {t("encounter.slot.label", { slot: match.officialSlot })}
                </span>
                <Text weight="semibold">
                  <time dateTime={match.scheduledStartAt}>
                    {format.format(new Date(match.scheduledStartAt))}
                  </time>
                </Text>
              </div>
            ))}
          </div>
        </>
      )}
      <div {...applyStyles(styles.header)}>
        <div {...applyStyles(styles.copy)}>
          <SectionTitle id="encounter-rescheduling" ref={sectionTitle} tabIndex={-1}>
            {t("reschedule.title")}
          </SectionTitle>
          <Caption>{t("reschedule.description")}</Caption>
        </div>
        {!operator && actions}
      </div>
      <Text role="status">{status}</Text>
      {state.kind === "ready" && !canCreate && !state.refreshFailed
        ? blocks.map((block) => (
            <Caption
              key={block.reason === "limit_reached" ? block.teamId : block.reason}
              id={block.reason === "result_protected" ? protectionId : undefined}
            >
              {block.reason === "limit_reached"
                ? t("reschedule.create.blocked.limit_reached", { team: teamName(block.teamId) })
                : t(`reschedule.create.blocked.${block.reason}`)}
            </Caption>
          ))
        : null}
      {notice ? <Text role="alert">{notice}</Text> : null}
      {state.kind === "ready" && formOpen ? (
        <ScheduleChangeCreateForm
          creation={state.creation}
          timeZone={view.competition.timeZone}
          format={format}
          teamName={teamName}
          create={state.commands.create}
          headingRef={createHeading}
          paused={state.refreshFailed}
          onCancel={cancelCreate}
          onClosed={(message, outcome) => {
            setCreating(false);
            if (outcome === "refused") setNotice(message);
            else setAnnouncement({ message, submitted: outcome });
            sectionTitle.current?.focus();
          }}
        />
      ) : null}
      {state.kind === "loading" ? (
        <div aria-busy="true">
          <Caption>{t("reschedule.loading")}</Caption>
          <Skeleton {...applyStyles(styles.skeleton)} />
        </div>
      ) : null}
      {state.kind === "forbidden" ? <Text>{t("reschedule.forbidden")}</Text> : null}
      {state.kind === "error" ? (
        <div role="alert" {...applyStyles(styles.actions)}>
          <Text>{t("reschedule.error")}</Text>
          <Button variant="outline" onClick={state.retry}>
            {t("common.retry")}
          </Button>
        </div>
      ) : null}
      {state.kind === "ready" && state.refreshFailed ? (
        <Text role="status">{t("reschedule.refreshFailed")}</Text>
      ) : null}
      {state.kind === "ready" && state.requests.length === 0 ? (
        <div {...applyStyles(operator ? styles.empty : styles.copy)}>
          {operator && <CalendarBlankIcon aria-hidden size={30} />}
          <Text tone="default" weight="medium">
            {t("reschedule.empty")}
          </Text>
          <Caption>{t("reschedule.emptyHelp")}</Caption>
        </div>
      ) : null}
      {state.kind === "ready" ? (
        <ol aria-label={t("reschedule.title")} {...applyStyles(styles.list)}>
          {state.requests.map((request) => (
            <ScheduleChangeRequestItem
              operator={operator}
              key={request.id}
              request={request}
              view={view}
              format={format}
              teamName={teamName}
              commands={state.commands}
              refreshFailed={state.refreshFailed}
              announce={(message) => setAnnouncement({ message })}
              onRecordWalkover={onRecordWalkover}
            />
          ))}
        </ol>
      ) : null}
      {operator && actions}
    </section>
  );
}
