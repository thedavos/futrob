import { useRef, useState, useId, type Dispatch, type RefObject } from "react";
import {
  buildOperatorIntent,
  OPERATOR_COMMANDS,
  operatorCommandsFor,
  type AdministrativeIntent,
  type OperatorCommand,
  type OperatorDraft,
  type OperatorDraftEvent,
  type OperatorIntent,
} from "@futrob/sdk";
import type { EncounterCandidateDto, EncounterViewDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  Heading,
  vis,
  SectionTitle,
  Skeleton,
  Text,
  useExternalSync,
} from "@futrob/ui";
import {
  ArrowsClockwiseIcon,
  ShieldCheckIcon,
  LockSimpleIcon,
  CaretDownIcon,
  CaretUpIcon,
  ClockCounterClockwiseIcon,
  HandPalmIcon,
} from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { AdministrativeEntry } from "./administrative-entry.ts";
import { DisputeCommandDialog } from "./dispute-command-dialog.tsx";
import { DISPUTE_REVIEW_ANCHOR } from "./dispute-review-anchor.ts";

import { currentSelectionCommand, readVersionOf, type SelectionRead } from "./selection-draft.ts";
import { SelectionHistory, SelectionOutcome, SelectionStatusSummary } from "./selection-record.tsx";
import {
  OfficialResultControls,
  officialResultActionsOf,
  type VoidOfficialResult,
} from "./official-result-controls.tsx";
import { ReviewProposals } from "./encounter-review-proposals.tsx";
import type { ProposalComparison } from "./encounter-comparison.ts";
import { diff } from "./encounter-difference.styles.ts";
import { compare, review } from "./encounter-review.styles.ts";
import { styles } from "./selection.styles.ts";
import { useCommandAttempt } from "./use-command-attempt.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

/** Every decision the operator panel sends: a dispute decision or an administrative result. */
export type ReviewIntent = OperatorIntent | AdministrativeIntent;

/** `hidden` covers "not an operator" and "not known yet": nothing renders or loads. */
export type DisputeReviewState =
  | { readonly kind: "hidden" }
  | {
      readonly kind: "visible";
      readonly read: SelectionRead<ReviewIntent>;
      /** Administrative result an entry point asked to open, already filled in (#356). */
      readonly administrativeEntry?: AdministrativeEntry | null;
      /** Absent where the panel cannot void, such as a story without an API. */
      readonly voidResult?: VoidOfficialResult;
    };

/**
 * The organization's view of the official selection: the current case with its
 * decisions, and the audit history. Reasons render as the server redacted them.
 */
export function DisputeReviewSection({
  administrativeEntry,
  candidates,
  comparison,
  onCompareEA,
  dispatch,
  draft,
  encounter,
  onInteract,
  state,
}: {
  /** An entry point on the page asked for the administrative result; wins over the URL's. */
  readonly administrativeEntry?: AdministrativeEntry | null;
  readonly candidates: readonly EncounterCandidateDto[];
  readonly comparison?: ProposalComparison | null;
  readonly onCompareEA?: () => void;
  readonly dispatch: Dispatch<OperatorDraftEvent>;
  readonly draft: OperatorDraft;
  readonly encounter: EncounterViewDto;
  readonly onInteract?: () => void;
  readonly state: DisputeReviewState;
}) {
  const { locale, t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  // The section mounts after its reads, too late for the router's hash scroll.
  useExternalSync(() => {
    if (state.kind === "hidden" || window.location.hash !== `#${DISPUTE_REVIEW_ANCHOR}`) return;
    heading.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [state.kind]);
  if (state.kind === "hidden") return null;
  const read = draft.submission.status === "refused" ? { kind: "forbidden" as const } : state.read;
  const accepted = currentSelectionCommand(draft, read);
  const format = getDateTimeFormat(locale, {
    timeZone: encounter.competition.timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <section aria-labelledby={DISPUTE_REVIEW_ANCHOR} {...applyStyles(review.root)}>
      <SectionTitle className={vis.srOnly} id={DISPUTE_REVIEW_ANCHOR} ref={heading} tabIndex={-1}>
        {t("encounter.review.title")}
      </SectionTitle>
      <Text
        aria-live="polite"
        as="p"
        role="status"
        tone="default"
        weight="medium"
        className={review.emptyStatus}
      >
        {accepted ? t(`encounter.review.command.${accepted}.success`) : ""}
      </Text>
      {read.kind === "loading" ? (
        <div aria-busy="true">
          <Caption>{t("encounter.review.loading")}</Caption>
          <Skeleton {...applyStyles(styles.skeleton)} />
        </div>
      ) : null}
      {read.kind === "forbidden" ? <Text>{t("encounter.review.forbidden")}</Text> : null}
      {read.kind === "error" ? (
        <RetryAlert message={t("encounter.review.error")} retry={read.retry} t={t} />
      ) : null}
      {read.kind === "ready" ? (
        <ReviewReady
          candidates={candidates}
          comparison={comparison}
          onCompareEA={onCompareEA}
          dispatch={dispatch}
          draft={draft}
          encounter={encounter}
          entry={administrativeEntry ?? state.administrativeEntry ?? null}
          format={format}
          heading={heading}
          onInteract={onInteract}
          read={read}
          voidResult={state.voidResult}
        />
      ) : null}
    </section>
  );
}

function ReviewReady({
  candidates,
  comparison,
  onCompareEA,
  dispatch,
  draft,
  encounter,
  entry,
  format,
  heading,
  onInteract,
  read,
  voidResult,
}: {
  readonly candidates: readonly EncounterCandidateDto[];
  readonly comparison?: ProposalComparison | null;
  readonly onCompareEA?: () => void;
  readonly dispatch: Dispatch<OperatorDraftEvent>;
  readonly draft: OperatorDraft;
  readonly encounter: EncounterViewDto;
  readonly entry: AdministrativeEntry | null;
  readonly format: Intl.DateTimeFormat;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly onInteract?: () => void;
  readonly read: Extract<SelectionRead<ReviewIntent>, { kind: "ready" }>;
  readonly voidResult?: VoidOfficialResult;
}) {
  const { t } = useI18n();
  const triggers = useRef<Partial<Record<OperatorCommand, HTMLButtonElement | null>>>({});
  const send = useCommandAttempt<OperatorCommand, OperatorIntent>(dispatch);
  const { view } = read;
  const allowed = operatorCommandsFor(view);
  const readVersion = readVersionOf(view);
  const resultActions = officialResultActionsOf(view, voidResult);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyId = useId();
  const HistoryCaret = historyOpen ? CaretUpIcon : CaretDownIcon;
  const differences = comparison?.slots.filter((row) => !row.same);
  const privacy = (
    <Caption as="span" className={[review.meta, !!comparison && diff.privacy]}>
      {comparison ? (
        <LockSimpleIcon aria-hidden size={14} />
      ) : (
        <ShieldCheckIcon aria-hidden size={16} />
      )}
      {t("encounter.review.private")}
      {view.selection &&
        " · " + t("encounter.selection.version", { version: view.selection.version })}
    </Caption>
  );
  const comparisonHeader =
    differences && view.selection
      ? {
          title:
            differences.length === 1
              ? t("encounter.compare.question", { slot: differences[0]!.slot })
              : t(
                  differences.length
                    ? "encounter.compare.questionMany"
                    : "encounter.compare.allSame",
                ),
          metadata: (
            <>
              <Caption as="span">
                {t("encounter.selection.round", { round: view.selection.round })}
              </Caption>
              {privacy}
            </>
          ),
        }
      : undefined;

  function submit(command: OperatorCommand) {
    const checked = buildOperatorIntent(command, view, draft.input, draft.submission);
    if (!checked.ok) return checked.missing;
    if (allowed.includes(command)) send(draft.submission, checked.intent, readVersion, read.submit);
    return null;
  }

  return (
    <>
      {read.refreshFailed ? <Text role="status">{t("encounter.review.refreshFailed")}</Text> : null}
      <div {...applyStyles(review.layout, !!comparison && review.comparisonLayout)}>
        <div {...applyStyles(review.column)}>
          <SelectionStatusSummary
            operator
            comparison={comparisonHeader}
            encounter={encounter}
            format={format}
            t={t}
            view={view}
          />
          <SelectionOutcome encounter={encounter} format={format} t={t} view={view} />
          <ReviewProposals
            comparison={comparison}
            onCompareEA={onCompareEA}
            candidates={candidates}
            encounter={encounter}
            format={format}
            t={t}
            view={view}
          />
          {allowed.length > 0 ? (
            <div {...applyStyles(compare.decision)}>
              {allowed.includes("review_dispute") && (
                <Caption className={diff.hint}>
                  {t("encounter.review.command.review_dispute.description")}
                </Caption>
              )}
              {allowed.map((command) => (
                <Button
                  dense
                  className={review.command}
                  key={command}
                  ref={(node) => {
                    triggers.current[command] = node;
                  }}
                  variant={command === "return_to_selection" ? "outline" : "default"}
                  onClick={() => {
                    onInteract?.();
                    dispatch({ type: "open", command });
                  }}
                >
                  {command === "review_dispute" && <HandPalmIcon aria-hidden />}
                  {t(`encounter.review.command.${command}.trigger`)}
                </Button>
              ))}
            </div>
          ) : resultActions.record || resultActions.void ? null : (
            <Caption>{t("encounter.review.noCommands")}</Caption>
          )}
          <OfficialResultControls
            // A new entry starts a new draft, already open; reset with a key, not an effect.
            key={entry ? JSON.stringify(entry) : "manual"}
            candidates={candidates}
            encounter={encounter}
            entry={entry}
            heading={heading}
            onInteract={onInteract}
            read={read}
            t={t}
            voidResult={voidResult}
          />
          {!comparison && privacy}
        </div>
        <div {...applyStyles(review.aside)}>
          <div {...applyStyles(review.heading)}>
            <Heading as="h3" className={review.title}>
              <button
                type="button"
                aria-expanded={historyOpen}
                aria-controls={historyId}
                {...applyStyles(review.mobileButton)}
                onClick={() => setHistoryOpen(!historyOpen)}
              >
                <ClockCounterClockwiseIcon size={17} aria-hidden />
                {t("encounter.review.tabs.history")}
                <HistoryCaret size={15} aria-hidden />
              </button>
              <span {...applyStyles(review.desktopTitle)}>
                {t("encounter.review.tabs.history")}
              </span>
            </Heading>
            <span {...applyStyles(review.count)}>
              <Caption as="span">
                {t("encounter.review.actionCount", { count: view.actions.length })}
              </Caption>
              <Button
                dense
                size="icon"
                variant="ghost"
                className={review.refresh}
                aria-label={t("encounter.review.refresh")}
                title={t("encounter.review.refresh")}
                disabled={read.refreshing}
                onClick={read.refresh}
              >
                <ArrowsClockwiseIcon aria-hidden />
              </Button>
            </span>
          </div>
          <div id={historyId} {...applyStyles(!historyOpen && review.folded)}>
            {view.actions.length > 0 ? (
              <SelectionHistory
                timelineCandidates={candidates}
                actions={view.actions}
                encounter={encounter}
                format={format}
                proposals={view.proposals}
                t={t}
              />
            ) : (
              <Caption>{t("encounter.review.historyEmpty")}</Caption>
            )}
          </div>
        </div>
      </div>
      {OPERATOR_COMMANDS.map((command) => (
        <DisputeCommandDialog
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
          readVersion={readVersion}
          t={t}
          view={view}
        />
      ))}
    </>
  );
}
