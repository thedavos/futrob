"use client";

import { useRef, type Dispatch, type RefObject } from "react";
import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  Card,
  ChoiceGroup,
  ChoiceGroupItem,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  SectionTitle,
  Skeleton,
  Text,
} from "@futrob/ui";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { selectionsFor, type EncounterPreview } from "./encounter-preview.ts";

import { SelectionCommandDialog } from "./selection-command-dialog.tsx";
import { currentProposalOf, readVersionOf, type SelectionRead } from "./selection-draft.ts";
import {
  buildTeamIntent,
  needsReason,
  teamCommandsFor,
  TEAM_COMMANDS,
  type TeamCommand,
  type TeamDraft,
  type TeamDraftEvent,
  type TeamIntent,
} from "./team-selection-draft.ts";
import {
  SelectionHistory,
  SelectionProposalList,
  SelectionStatusSummary,
} from "./selection-record.tsx";
import { styles } from "./selection.styles.ts";
import { useCommandAttempt } from "./use-command-attempt.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export type TeamSide = "home" | "away";

export type ActingTeam = {
  readonly side: TeamSide;
  /** Sides the actor's server capabilities say it speaks for. */
  readonly sides: readonly TeamSide[];
  readonly choose: (side: TeamSide) => void;
};

/** `hidden` covers both "not a representative" and "not known yet": nothing renders. */
export type TeamSelectionState =
  | { readonly kind: "hidden" }
  | {
      readonly kind: "visible";
      readonly acting: ActingTeam;
      readonly read: SelectionRead<TeamIntent>;
    };

export function TeamSelectionSection({
  candidates,
  dispatch,
  draft,
  encounter,
  onInteract,
  preview,
  state,
}: {
  readonly candidates: readonly EncounterCandidateDto[];
  readonly dispatch: Dispatch<TeamDraftEvent>;
  readonly draft: TeamDraft;
  readonly encounter: EncounterViewDto;
  readonly onInteract?: () => void;
  readonly preview: EncounterPreview;
  readonly state: TeamSelectionState;
}) {
  const { locale, t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  if (state.kind === "hidden") return null;
  const { acting } = state;
  const read = draft.submission.status === "refused" ? { kind: "forbidden" as const } : state.read;
  const format = getDateTimeFormat(locale, {
    timeZone: encounter.competition.timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <Card aria-labelledby="encounter-selection" className={styles.card}>
      <div {...applyStyles(styles.header)}>
        <div {...applyStyles(styles.copy)}>
          <SectionTitle id="encounter-selection" ref={heading} tabIndex={-1}>
            {t("encounter.selection.title")}
          </SectionTitle>
          <Caption>{t("encounter.selection.description")}</Caption>
          <Text aria-live="polite" as="p" role="status" tone="default" weight="medium">
            {draft.accepted ? t(`encounter.selection.command.${draft.accepted}.success`) : ""}
          </Text>
        </div>
        {read.kind === "ready" ? (
          <Button variant="ghost" disabled={read.refreshing} onClick={read.refresh}>
            <ArrowsClockwiseIcon aria-hidden="true" />
            {t("encounter.selection.refresh")}
          </Button>
        ) : null}
      </div>
      <ActingAs acting={acting} encounter={encounter} />
      {read.kind === "loading" ? (
        <div aria-busy="true">
          <Caption>{t("encounter.selection.loading")}</Caption>
          <Skeleton {...applyStyles(styles.skeleton)} />
        </div>
      ) : null}
      {read.kind === "forbidden" ? <Text>{t("encounter.selection.forbidden")}</Text> : null}
      {read.kind === "error" ? (
        <RetryAlert message={t("encounter.selection.error")} retry={read.retry} t={t} />
      ) : null}
      {read.kind === "ready" ? (
        <SelectionReady
          candidates={candidates}
          dispatch={dispatch}
          draft={draft}
          encounter={encounter}
          format={format}
          heading={heading}
          onInteract={onInteract}
          preview={preview}
          read={read}
          actingTeamId={encounter[acting.side].teamId}
        />
      ) : null}
    </Card>
  );
}

function ActingAs({
  acting,
  encounter,
}: {
  readonly acting: ActingTeam;
  readonly encounter: EncounterViewDto;
}) {
  const { t } = useI18n();
  if (acting.sides.length < 2) {
    return (
      <Text look="label">
        {t("encounter.selection.actingAs")}: {encounter[acting.side].name}
      </Text>
    );
  }
  return (
    <div {...applyStyles(styles.acting)}>
      <Text look="label">{t("encounter.selection.actingAs")}</Text>
      <ChoiceGroup
        aria-label={t("encounter.selection.actingAs")}
        value={acting.side}
        onValueChange={(side: TeamSide) => acting.choose(side)}
        className={styles.sides}
      >
        {acting.sides.map((side) => (
          <ChoiceGroupItem appearance="pill" key={side} value={side}>
            {encounter[side].name}
          </ChoiceGroupItem>
        ))}
      </ChoiceGroup>
    </div>
  );
}

function SelectionReady({
  actingTeamId,
  candidates,
  dispatch,
  draft,
  encounter,
  format,
  heading,
  onInteract,
  preview,
  read,
}: {
  readonly candidates: readonly EncounterCandidateDto[];
  readonly dispatch: Dispatch<TeamDraftEvent>;
  readonly draft: TeamDraft;
  readonly encounter: EncounterViewDto;
  readonly format: Intl.DateTimeFormat;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly onInteract?: () => void;
  readonly preview: EncounterPreview;
  readonly read: Extract<SelectionRead<TeamIntent>, { kind: "ready" }>;
  readonly actingTeamId: string;
}) {
  const { t } = useI18n();
  const triggers = useRef<Partial<Record<TeamCommand, HTMLButtonElement | null>>>({});
  const send = useCommandAttempt<TeamCommand, TeamIntent>(dispatch);
  const { view } = read;
  const allowed = teamCommandsFor(view, actingTeamId);
  const target = currentProposalOf(view);
  const readVersion = readVersionOf(view);
  const shown = TEAM_COMMANDS.filter(
    (command) => allowed.includes(command) || draft.open === command,
  );

  function submit(command: TeamCommand) {
    const checked = buildTeamIntent(command, {
      proposalId: target?.id ?? null,
      selections: selectionsFor(encounter, candidates, draft.input.assignments),
      reason: needsReason(command) ? draft.input.reasons[command] : "",
    });
    if (!checked.ok) return checked.missing;
    if (allowed.includes(command)) send(draft.submission, checked.intent, readVersion, read.submit);
    return null;
  }

  return (
    <>
      {read.refreshFailed ? (
        <Text role="status">{t("encounter.selection.refreshFailed")}</Text>
      ) : null}
      <SelectionStatusSummary encounter={encounter} format={format} t={t} view={view} />
      {view.selection === null ? (
        <div {...applyStyles(styles.copy)}>
          <Text tone="default" weight="medium">
            {t("encounter.selection.empty.title")}
          </Text>
          <Caption>{t("encounter.selection.empty.description")}</Caption>
        </div>
      ) : null}
      {shown.length > 0 ? (
        <div {...applyStyles(styles.actions)}>
          {shown.map((command) => (
            <Button
              key={command}
              ref={(node) => {
                triggers.current[command] = node;
              }}
              variant={command === "confirm" || command === "propose" ? "default" : "outline"}
              onClick={() => {
                onInteract?.();
                dispatch({ type: "open", command });
              }}
            >
              {t(`encounter.selection.command.${command}.trigger`)}
            </Button>
          ))}
        </div>
      ) : (
        <Caption>{t("encounter.selection.noCommands")}</Caption>
      )}
      {TEAM_COMMANDS.map((command) => (
        <SelectionCommandDialog
          available={allowed.includes(command)}
          candidates={candidates}
          command={command}
          dispatch={dispatch}
          draft={draft}
          encounter={encounter}
          finalFocus={() => {
            // After a success the refetched view may drop the trigger right after closing.
            const trigger = triggers.current[command];
            return draft.accepted !== command && trigger?.isConnected ? trigger : heading.current;
          }}
          key={command}
          onSubmit={() => submit(command)}
          preview={preview}
          readVersion={readVersion}
          t={t}
          target={target}
        />
      ))}
      {view.proposals.length > 0 ? (
        <SelectionProposalList
          candidates={candidates}
          encounter={encounter}
          format={format}
          t={t}
          view={view}
        />
      ) : null}
      {view.actions.length > 0 ? (
        <Collapsible>
          <CollapsibleTrigger>{t("encounter.selection.history.title")}</CollapsibleTrigger>
          <CollapsibleContent>
            <SelectionHistory
              actions={view.actions}
              encounter={encounter}
              format={format}
              proposals={view.proposals}
              t={t}
            />
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </>
  );
}
