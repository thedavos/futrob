"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import type { ListManualCandidatesResponse, ManualCandidateDto } from "@futrob/api-contracts";
import type { SlotAssignments } from "@futrob/sdk";
import type { ClockPort } from "@futrob/shared-kernel";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Field,
  FieldLabel,
  Input,
  Text,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { Formats } from "./encounter-parts.tsx";
import type { CaptureActor, ManualResults } from "./manual-results-context.tsx";
import {
  captureDraftFrom,
  checkCapture,
  EMPTY_PLAYER,
  PLAYER_STATS,
  playerKey,
  playerStatLimit,
  TEAM_SIDES,
  type CaptureIssue,
  type PlayerDraft,
  type SlotCaptureDraft,
  type TeamSideKey,
} from "./manual-results-model.ts";
import { useHasStarted } from "./manual-results-queries.ts";
import { styles } from "./manual-results.styles.ts";
import { styles as shared } from "./selection.styles.ts";

type Props = {
  readonly actor: CaptureActor;
  /** Proposal being answered: its scores fill the form until the reader edits them. */
  readonly answering?: SlotAssignments | null;
  readonly clock?: ClockPort;
  readonly data: ListManualCandidatesResponse;
  readonly formats: Formats;
  readonly label: string;
  readonly manual: ManualResults;
  readonly onCaptured: (candidates: readonly ManualCandidateDto[]) => void;
  readonly onInteract?: () => void;
  readonly submitLabel: string;
};

/**
 * One score per official match and, when the competition records them, who played and what
 * they did. Saving only creates a candidate: the caller opens the step that sends it.
 */
export function ManualCaptureForm(props: Props) {
  const { t } = useI18n();
  const lastStart = props.data.slots.reduce(
    (latest, { scheduledStartAt }) =>
      Date.parse(scheduledStartAt) > Date.parse(latest) ? scheduledStartAt : latest,
    props.data.slots[0]!.scheduledStartAt,
  );
  const open = useHasStarted(lastStart, props.clock);
  if (!open)
    return (
      <Alert variant="info">
        <AlertDescription role="status">
          <Text as="p" tone="default" weight="medium">
            {t("encounter.manual.early.title")}
          </Text>
          <Text as="p">
            {t("encounter.manual.early.description", {
              time: props.formats.kickoff.format(new Date(lastStart)),
            })}
          </Text>
        </AlertDescription>
      </Alert>
    );
  return <CaptureFields {...props} />;
}

function CaptureFields({
  actor,
  answering = null,
  data,
  formats,
  label,
  manual,
  onCaptured,
  onInteract,
  submitLabel,
}: Props) {
  const { t } = useI18n();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [reported, setReported] = useState<CaptureIssue | null>(null);
  const [failure, setFailure] = useState<{ readonly code: string | null } | null>(null);
  const [pending, setPending] = useState(false);
  const draft = manual.draftOf(actor) ?? captureDraftFrom(data, answering, actor.teamId);
  const check = checkCapture(draft, data);
  // Only the problem the last submit named, and only while it is still there.
  const issue =
    !check.ok &&
    reported?.code === check.issue.code &&
    reported.officialSlot === check.issue.officialSlot &&
    reported.side === check.issue.side &&
    reported.player === check.issue.player
      ? reported
      : null;
  const errorId = `${id}-error`;

  function edit(officialSlot: number, change: (slot: SlotCaptureDraft) => SlotCaptureDraft) {
    onInteract?.();
    setFailure(null);
    manual.editDraft(
      actor,
      draft.map((slot) => (slot.officialSlot === officialSlot ? change(slot) : slot)),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    onInteract?.();
    setFailure(null);
    if (!check.ok) {
      // The field may sit in a closed roster: open it before moving focus there.
      flushSync(() => setReported(check.issue));
      form.current?.querySelector<HTMLElement>("[data-issue] input")?.focus();
      return;
    }
    setReported(null);
    setPending(true);
    const outcome = await manual.capture({ actingTeamId: actor.teamId, slots: check.slots });
    setPending(false);
    if (outcome.ok) onCaptured(outcome.candidates);
    else setFailure({ code: outcome.code });
  }

  return (
    <form
      aria-busy={pending}
      aria-label={label}
      noValidate
      ref={form}
      onSubmit={(event) => void submit(event)}
      {...applyStyles(styles.form)}
    >
      {draft.map((slot) => {
        const slotIssue = issue?.officialSlot === slot.officialSlot ? issue : null;
        const startsAt = data.slots.find(
          ({ officialSlot }) => officialSlot === slot.officialSlot,
        )?.scheduledStartAt;
        return (
          <fieldset disabled={pending} key={slot.officialSlot} {...applyStyles(styles.fieldset)}>
            <legend {...applyStyles(typography.label)}>
              {t("encounter.slot.label", { slot: slot.officialSlot })}
              {startsAt ? ` · ${formats.kickoff.format(new Date(startsAt))}` : ""}
            </legend>
            <div {...applyStyles(styles.scores)}>
              {TEAM_SIDES.map((side) => {
                const invalid = slotIssue?.player === null && slotIssue.side === side;
                return (
                  <Field
                    data-issue={invalid || undefined}
                    disabled={pending}
                    invalid={invalid}
                    key={side}
                  >
                    <FieldLabel>
                      {t("encounter.manual.form.goals", { team: data[side].name })}
                    </FieldLabel>
                    <Input
                      aria-describedby={invalid ? errorId : undefined}
                      aria-invalid={invalid}
                      aria-required="true"
                      id={`${id}-${slot.officialSlot}-${side}`}
                      inputMode="numeric"
                      max={99}
                      min={0}
                      type="number"
                      value={slot[side]}
                      onChange={(event) => {
                        const { value } = event.target;
                        edit(slot.officialSlot, (current) =>
                          side === "home"
                            ? { ...current, home: value }
                            : { ...current, away: value },
                        );
                      }}
                    />
                  </Field>
                );
              })}
            </div>
            {data.playerStatsEnabled ? (
              <>
                <Caption>{t("encounter.manual.players.help")}</Caption>
                {TEAM_SIDES.map((side) => (
                  <TeamPlayers
                    disabled={pending}
                    errorId={errorId}
                    invalidPlayer={slotIssue?.side === side ? slotIssue.player : null}
                    key={side}
                    slot={slot}
                    t={t}
                    team={data[side]}
                    onEdit={(players) =>
                      edit(slot.officialSlot, (current) => ({
                        ...current,
                        players: { ...current.players, ...players },
                      }))
                    }
                  />
                ))}
              </>
            ) : null}
            {slotIssue ? (
              <Text id={errorId} role="alert" className={shared.danger}>
                {t.error(slotIssue.code)}
              </Text>
            ) : null}
          </fieldset>
        );
      })}
      {failure ? (
        <Alert variant="destructive">
          <AlertDescription role="alert">
            {failure.code ? t.error(failure.code) : t("encounter.manual.form.unknown")}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button className={styles.submit} disabled={pending} focusableWhenDisabled type="submit">
        {pending
          ? t("encounter.manual.form.submitting")
          : failure && failure.code === null
            ? t("common.retry")
            : submitLabel}
      </Button>
    </form>
  );
}

function TeamPlayers({
  disabled,
  errorId,
  invalidPlayer,
  onEdit,
  slot,
  t,
  team,
}: {
  readonly disabled: boolean;
  readonly errorId: string;
  readonly invalidPlayer: string | null;
  readonly onEdit: (players: Readonly<Record<string, PlayerDraft>>) => void;
  readonly slot: SlotCaptureDraft;
  readonly t: Translator;
  readonly team: ListManualCandidatesResponse[TeamSideKey];
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const rows = team.roster.map((player) => {
    const key = playerKey(team.teamId, player.playerProfileId);
    return { ...player, key, line: slot.players[key] ?? EMPTY_PLAYER };
  });
  const played = rows.filter(({ line }) => line.played).length;
  return (
    <Collapsible open={expanded || invalidPlayer !== null} onOpenChange={setExpanded}>
      <CollapsibleTrigger>
        {t("encounter.manual.players.team", { team: team.name, count: played })}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div
          aria-label={t("encounter.manual.players.label", {
            team: team.name,
            slot: slot.officialSlot,
          })}
          role="group"
          {...applyStyles(styles.players)}
        >
          {rows.length === 0 ? (
            <Caption>{t("encounter.manual.players.empty")}</Caption>
          ) : (
            <Button
              className={styles.all}
              disabled={disabled || played === rows.length}
              variant="outline"
              onClick={() =>
                onEdit(
                  Object.fromEntries(rows.map(({ key, line }) => [key, { ...line, played: true }])),
                )
              }
            >
              {t("encounter.manual.players.all")}
            </Button>
          )}
          {rows.map(({ key, line, displayName, playerProfileId }) => {
            const name = displayName ?? t("encounter.manual.players.unnamed");
            const invalid = invalidPlayer === key;
            return (
              <div
                aria-label={name}
                key={playerProfileId}
                role="group"
                {...applyStyles(styles.player)}
              >
                <div {...applyStyles(shared.check)}>
                  <Checkbox
                    checked={line.played}
                    disabled={disabled}
                    id={`${id}-${playerProfileId}`}
                    onCheckedChange={(checked) => onEdit({ [key]: { ...line, played: checked } })}
                  />
                  <label
                    htmlFor={`${id}-${playerProfileId}`}
                    {...applyStyles(typography.label, shared.checkLabel)}
                  >
                    {name}
                  </label>
                </div>
                {line.played ? (
                  <div data-issue={invalid || undefined} {...applyStyles(styles.stats)}>
                    {PLAYER_STATS.map((stat) => (
                      <Field disabled={disabled} invalid={invalid} key={stat}>
                        <FieldLabel>{t(`encounter.manual.players.${stat}`)}</FieldLabel>
                        <Input
                          aria-describedby={invalid ? errorId : undefined}
                          aria-invalid={invalid}
                          id={`${id}-${playerProfileId}-${stat}`}
                          inputMode="numeric"
                          max={playerStatLimit(stat)}
                          min={0}
                          placeholder="0"
                          type="number"
                          value={line[stat]}
                          onChange={(event) =>
                            onEdit({ [key]: { ...line, [stat]: event.target.value } })
                          }
                        />
                      </Field>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
