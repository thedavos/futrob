import type { ProposalComparison } from "./encounter-comparison.ts";
import { ComparisonCandidates } from "./encounter-comparison-candidates.tsx";
import type { ReactNode } from "react";
import type {
  EncounterCandidateWindowDto,
  EncounterViewDto,
  ListEncounterCandidatesResponse,
} from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  applyStyles,
  typography,
  Button,
  Caption,
  Card,
  Heading,
  SectionTitle,
  Text,
} from "@futrob/ui";
import {
  ArrowsClockwiseIcon,
  LinkBreakIcon,
  LockIcon,
  SoccerBallIcon,
} from "@phosphor-icons/react";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { ProviderSyncState } from "./encounter-provider-sync-queries.ts";
import { CandidateRow } from "./encounter-candidate-row.tsx";
import { candidateKey, slotOf, type OfficialSlot, type SlotAssignments } from "@futrob/sdk";
import { EncounterCandidateRowsSkeleton } from "./encounter-page-skeleton.tsx";
import { styles } from "./encounter-page.styles.ts";
import { type Formats } from "./encounter-parts.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { ProviderSyncPanel } from "./encounter-provider-sync.tsx";
import { syncStyles } from "./encounter-provider-sync.styles.ts";

export type CandidatesState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      readonly data: ListEncounterCandidatesResponse;
      readonly updatedAt: number;
      readonly refreshing: boolean;
      readonly refreshFailed: boolean;
      readonly refresh: () => void;
      /** «Sincronizar con EA», for those who may sync; absent otherwise. */
      readonly sync?: ProviderSyncState;
    };

export function CandidatesSection({
  comparison,
  approvedAssignments,
  proposedAssignments,
  canAssign,
  assignments,
  formats,
  onAssign,
  selectionLocked = false,
  state,
  t,
  view,
}: {
  readonly comparison?: ProposalComparison | null;
  readonly approvedAssignments?: SlotAssignments | null;
  readonly proposedAssignments: SlotAssignments | null;
  readonly canAssign: boolean;
  readonly assignments: SlotAssignments;
  readonly formats: Formats;
  readonly onAssign: (slot: OfficialSlot, key: string) => void;
  readonly selectionLocked?: boolean;
  readonly state: CandidatesState;
  readonly t: Translator;
  readonly view: EncounterViewDto;
}) {
  // Syncing needs both EA clubs, and an official result closes the selection: past that,
  // a sync would only spend quota.
  const ready = state.kind === "ready" ? state : null;
  const data = ready?.data.status === "ready" ? ready.data : null;
  const sync = data && !selectionLocked ? ready?.sync : undefined;
  const refreshLabel = t(
    ready?.refreshing ? "encounter.candidates.refreshing" : "encounter.candidates.refresh",
  );
  return (
    <Card
      aria-labelledby="encounter-candidates"
      className={[styles.panelCard, sync && syncStyles.card]}
    >
      <div {...applyStyles(sync ? syncStyles.head : styles.sectionHead)}>
        <div {...applyStyles(styles.sectionCopy)}>
          <div {...applyStyles(syncStyles.heading)}>
            <SectionTitle id="encounter-candidates" className={sync && syncStyles.sectionTitle}>
              {t("encounter.candidates.title")}
            </SectionTitle>
            {sync && data && (
              <span {...applyStyles(typography.caption, syncStyles.count)}>
                {data.candidates.length}
              </span>
            )}
          </div>
          {!sync && <Caption>{t("encounter.candidates.description")}</Caption>}
          {!sync && state.kind === "ready" && (
            <Caption>
              {t("encounter.candidates.updated", {
                time: formats.clock.format(new Date(state.updatedAt)),
              })}
            </Caption>
          )}
        </div>
        {state.kind === "ready" && (
          <Button
            dense={!!sync}
            disabled={state.refreshing}
            onClick={state.refresh}
            variant="ghost"
            className={sync && syncStyles.refresh}
            aria-label={refreshLabel}
            title={sync ? refreshLabel : undefined}
          >
            <ArrowsClockwiseIcon aria-hidden="true" />
            <span {...applyStyles(sync && syncStyles.refreshLabel)}>{refreshLabel}</span>
          </Button>
        )}
      </div>
      {sync && state.kind === "ready" && (
        <ProviderSyncPanel clock={formats.clock} state={sync} t={t} updatedAt={state.updatedAt} />
      )}
      {state.kind === "ready" && state.refreshFailed ? (
        <Alert variant="warning">
          <AlertDescription>{t("encounter.candidates.refreshFailed")}</AlertDescription>
        </Alert>
      ) : null}
      <CandidatesBody
        comparison={comparison}
        proposedAssignments={proposedAssignments}
        canAssign={canAssign}
        approvedAssignments={approvedAssignments ?? null}
        assignments={assignments}
        formats={formats}
        onAssign={onAssign}
        selectionLocked={selectionLocked}
        state={state}
        t={t}
        view={view}
      />
    </Card>
  );
}

function CandidatesBody({
  comparison,
  approvedAssignments,
  proposedAssignments,
  canAssign,
  assignments,
  formats,
  onAssign,
  selectionLocked,
  state,
  t,
  view,
}: {
  readonly comparison?: ProposalComparison | null;
  readonly approvedAssignments: SlotAssignments | null;
  readonly proposedAssignments: SlotAssignments | null;
  readonly canAssign: boolean;
  readonly assignments: SlotAssignments;
  readonly formats: Formats;
  readonly onAssign: (slot: OfficialSlot, key: string) => void;
  readonly selectionLocked: boolean;
  readonly state: CandidatesState;
  readonly t: Translator;
  readonly view: EncounterViewDto;
}) {
  switch (state.kind) {
    case "loading":
      return (
        <div aria-busy="true">
          <EncounterCandidateRowsSkeleton />
        </div>
      );
    case "forbidden":
      return (
        <Notice
          description={t("encounter.candidates.forbidden.description")}
          icon={<LockIcon aria-hidden="true" size={24} />}
          title={t("encounter.candidates.forbidden.title")}
        />
      );
    case "error":
      return <RetryAlert message={t("encounter.candidates.error")} retry={state.retry} t={t} />;
    case "ready":
      break;
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }

  const data = state.data;
  switch (data.status) {
    case "clubs_not_connected":
      return (
        <Notice
          description={t("encounter.candidates.notConnected.description")}
          icon={<LinkBreakIcon aria-hidden="true" size={24} />}
          title={t("encounter.candidates.notConnected.title")}
        >
          {data.sides.map((side) => (
            <Text key={side} tone="default" weight="medium">
              {t("encounter.candidates.notConnected.side", { team: view[side].name })}
            </Text>
          ))}
        </Notice>
      );
    case "provider_mismatch":
      return (
        <Notice
          description={t("encounter.candidates.providerMismatch.description")}
          icon={<LinkBreakIcon aria-hidden="true" size={24} />}
          title={t("encounter.candidates.providerMismatch.title")}
        />
      );
    case "ready":
      if (data.candidates.length === 0) {
        return (
          <Notice
            description={t("encounter.candidates.empty.description")}
            icon={<SoccerBallIcon aria-hidden="true" size={24} />}
            title={t("encounter.candidates.empty.title")}
          >
            <Caption>{searchedWindowsLabel(data.windows, formats, t)}</Caption>
          </Notice>
        );
      }
      return (
        <>
          <Caption>{searchedWindowsLabel(data.windows, formats, t)}</Caption>
          {comparison ? (
            <ComparisonCandidates
              candidates={data.candidates}
              comparison={comparison}
              formats={formats}
              view={view}
              t={t}
            />
          ) : (
            <ul aria-label={t("encounter.candidates.list")} {...applyStyles(styles.list)}>
              {data.candidates.map((candidate, index) => {
                const key = candidateKey(candidate);
                const approvedSlot = approvedAssignments ? slotOf(approvedAssignments, key) : null;
                return (
                  <CandidateRow
                    approvedSlot={approvedSlot}
                    assignedSlot={slotOf(assignments, key)}
                    candidate={candidate}
                    first={index === 0}
                    formats={formats}
                    key={key}
                    onAssign={(slot) => onAssign(slot, key)}
                    selectionLocked={selectionLocked}
                    view={view}
                    proposedSlot={proposedAssignments ? slotOf(proposedAssignments, key) : null}
                    canAssign={canAssign}
                    t={t}
                  />
                );
              })}
            </ul>
          )}
        </>
      );
    default: {
      const exhaustive: never = data;
      return exhaustive;
    }
  }
}

/** Why the evidence list has nothing to show; the manual list reuses it. */
export function Notice({
  children,
  description,
  icon,
  title,
}: {
  readonly children?: ReactNode;
  readonly description: string;
  readonly icon: ReactNode;
  readonly title: string;
}) {
  return (
    <div {...applyStyles(styles.notice)}>
      <span {...applyStyles(styles.noticeIcon)}>{icon}</span>
      <div {...applyStyles(styles.noticeCopy)}>
        <Heading as="h3">{title}</Heading>
        {children}
        <Caption>{description}</Caption>
      </div>
    </div>
  );
}

/** «Buscados entre … y …, y entre … y …»: every window searched, one per distant slot (#360). */
function searchedWindowsLabel(
  windows: readonly EncounterCandidateWindowDto[],
  formats: Formats,
  t: Translator,
): string {
  const ranges = windows.map((window) =>
    t("encounter.candidates.windowRange", {
      from: formats.kickoff.format(new Date(window.from)),
      to: formats.kickoff.format(new Date(window.to)),
    }),
  );
  return t("encounter.candidates.window", {
    ranges: new Intl.ListFormat(t.locale, { type: "conjunction" }).format(ranges),
  });
}
