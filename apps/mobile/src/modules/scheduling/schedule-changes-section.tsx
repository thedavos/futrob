import { useState } from "react";
import { View } from "react-native";
import type { EncounterViewDto, ScheduleChangeRequestDto } from "@futrob/api-contracts";
import {
  blockedScheduleChangeReasons,
  canResolveScheduleChange,
  currentScheduleChangeProposal,
  isPendingScheduleChange,
  offeredScheduleChangeResponses,
  scheduleChangeCreationBlocks,
  scheduleChangeSummary,
  type ScheduleChangeResponseAction,
} from "@futrob/sdk";
import { useMobileCopy, type MobileLanguage } from "@/modules/identity/mobile-copy";
import { theme } from "@/theme/theme";
import { Button, Card, EmptyState, ErrorState, LoadingState, Text } from "@/ui";
import {
  CreateRequestDialog,
  draftResponder,
  ResponseDialog,
  type OnClosed,
} from "./reschedule-dialogs";
import { ResolveDialog } from "./resolve-dialog";
import { ScheduleChangeHistory, type WalkoverAction } from "./schedule-change-history";
import { formatCompetitionInstant, rescheduleCopy, type RescheduleCopy } from "./reschedule-copy";
import type { ScheduleChangesState } from "./use-schedule-changes";

type OpenDialog =
  | { readonly kind: "create" }
  | {
      readonly kind: "respond";
      readonly requestId: string;
      readonly action: ScheduleChangeResponseAction;
      readonly responder: ScheduleChangeRequestDto["respondAs"];
    }
  | { readonly kind: "resolve"; readonly requestId: string };

/**
 * The Encounter's schedule change requests, a section of the Match Center on web's Encounter
 * route. Request, counter, accept, reject and resolve are offered only where the server's
 * `creation`, `allowedActions` and `respondAs` allow them. Shares the Encounter read (same query
 * key) instead of fetching it twice.
 */
export function EncounterScheduleChanges({
  covered,
  changes,
  view,
  renderWalkover,
}: {
  readonly covered: boolean;
  readonly changes: ScheduleChangesState;
  readonly view: EncounterViewDto;
  readonly renderWalkover?: WalkoverAction;
}) {
  const { language } = useMobileCopy();
  return (
    <ScheduleChangesSection
      key={changes.kind}
      covered={covered}
      state={changes}
      view={view}
      renderWalkover={renderWalkover}
      copy={rescheduleCopy(language)}
      language={language}
    />
  );
}

export function ScheduleChangesSection({
  covered,
  state,
  view,
  copy,
  language,
  renderWalkover,
}: {
  readonly covered: boolean;
  readonly state: ScheduleChangesState;
  readonly view: EncounterViewDto;
  readonly copy: RescheduleCopy;
  readonly language: MobileLanguage;
  readonly renderWalkover?: WalkoverAction;
}) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [announcement, setAnnouncement] = useState<{
    message: string;
    submitted?: Pick<ScheduleChangeRequestDto, "id" | "version">;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const teamName = (id: string) =>
    id === view.home.teamId ? view.home.name : id === view.away.teamId ? view.away.name : id;
  const blocks = state.kind === "ready" ? scheduleChangeCreationBlocks(state.creation) : [];
  const canCreate = state.kind === "ready" && blocks.length === 0;
  // A confirmed change of authority ends this reply, even if access later returns.
  // Keep the draft during a pending or failed refresh and for ordinary version conflicts.
  if (dialog?.kind === "respond" && state.kind === "ready" && !state.refreshFailed) {
    const current = state.requests.find((request) => request.id === dialog.requestId);
    const responder = current && draftResponder(current, dialog.action, view);
    if (
      !current ||
      !offeredScheduleChangeResponses(current).includes(dialog.action) ||
      responder?.authority !== dialog.responder?.authority ||
      (responder?.authority === "rival_team" &&
        dialog.responder?.authority === "rival_team" &&
        responder.teamId !== dialog.responder.teamId)
    ) {
      setDialog(null);
    }
  }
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
  const open = (next: OpenDialog) => {
    setNotice(null);
    setAnnouncement(null);
    setDialog(next);
  };
  const onClosed: OnClosed = (message, outcome) => {
    setDialog(null);
    if (outcome !== "refused") {
      setNotice(null);
      setAnnouncement({ message, submitted: outcome === "sent" ? undefined : outcome });
    } else {
      setAnnouncement(null);
      setNotice(message);
    }
  };

  const summary = covered ? null : (
    <>
      <View style={{ gap: theme.spacing[2] }}>
        <Text role="title" accessibilityRole="header">
          {copy.title}
        </Text>
        <Text role="caption" color="muted-foreground">
          {copy.description}
        </Text>
      </View>
      {state.kind === "ready" ? (
        <View style={{ gap: theme.spacing[2] }}>
          {canCreate || protectedResult ? (
            <Button
              label={copy.create.open}
              disabled={!canCreate}
              accessibilityHint={protectedResult ? copy.create.blocked.result_protected : undefined}
              onPress={canCreate ? () => open({ kind: "create" }) : undefined}
            />
          ) : null}
          <Button
            variant="outline"
            label={copy.refresh}
            loading={state.refreshing}
            onPress={state.refresh}
          />
        </View>
      ) : null}
      {status ? (
        <Text color="muted-foreground" accessibilityLiveRegion="polite">
          {status}
        </Text>
      ) : null}
      {notice ? (
        <Text color="danger" accessibilityRole="alert" accessibilityLiveRegion="assertive">
          {notice}
        </Text>
      ) : null}
      {state.kind === "ready" && !canCreate && !state.refreshFailed
        ? blocks.map((block) => (
            <Text
              key={block.reason === "limit_reached" ? block.teamId : block.reason}
              role="caption"
              color="muted-foreground"
            >
              {block.reason === "limit_reached"
                ? copy.create.blocked.limit_reached(teamName(block.teamId))
                : copy.create.blocked[block.reason]}
            </Text>
          ))
        : null}
      {state.kind === "loading" ? <LoadingState label={copy.loading} rows={2} /> : null}
      {state.kind === "forbidden" ? <EmptyState title={copy.forbidden} /> : null}
      {state.kind === "error" ? (
        <ErrorState
          title={copy.error}
          retryLabel={copy.retry}
          onRetry={state.retry}
          retrying={state.retrying}
        />
      ) : null}
      {state.kind === "ready" && state.refreshFailed ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {copy.refreshFailed}
        </Text>
      ) : null}
      {state.kind === "ready" && state.requests.length === 0 ? (
        <EmptyState title={copy.empty} description={copy.emptyHelp} />
      ) : null}
    </>
  );
  return (
    <View style={covered ? { display: "none" } : { gap: theme.spacing[4] }}>
      {summary}
      {state.kind === "ready"
        ? state.requests.map((request) => (
            <RequestCard
              covered={covered}
              key={request.id}
              request={request}
              view={view}
              copy={copy}
              language={language}
              teamName={teamName}
              refreshFailed={state.refreshFailed}
              renderWalkover={
                request.organizationId === view.competition.organizationId &&
                request.competitionId === view.competition.id &&
                request.encounterId === view.encounterId
                  ? renderWalkover
                  : undefined
              }
              onOpen={open}
            />
          ))
        : null}
      {state.kind === "ready" && dialog ? (
        <OpenedDialog
          covered={covered}
          dialog={dialog}
          state={state}
          view={view}
          copy={copy}
          language={language}
          teamName={teamName}
          canCreate={canCreate}
          onCancel={() => setDialog(null)}
          onClosed={onClosed}
        />
      ) : null}
    </View>
  );
}

function OpenedDialog({
  dialog,
  state,
  canCreate,
  ...shared
}: {
  readonly covered: boolean;
  readonly dialog: OpenDialog;
  readonly state: Extract<ScheduleChangesState, { kind: "ready" }>;
  readonly view: EncounterViewDto;
  readonly copy: RescheduleCopy;
  readonly language: MobileLanguage;
  readonly teamName: (teamId: string) => string;
  readonly canCreate: boolean;
  readonly onCancel: () => void;
  readonly onClosed: OnClosed;
}) {
  const props = { ...shared, paused: state.refreshFailed };
  if (dialog.kind === "create") {
    // A reread that blocks creation closes the draft, as web's form disappears.
    return canCreate ? (
      <CreateRequestDialog {...props} creation={state.creation} create={state.commands.create} />
    ) : null;
  }
  const request = state.requests.find((entry) => entry.id === dialog.requestId);
  if (!request) return null;
  if (dialog.kind === "resolve") {
    return canResolveScheduleChange(request) ? (
      <ResolveDialog
        key={`${request.id}:${request.version}`}
        {...props}
        request={request}
        resolve={state.commands.resolve}
      />
    ) : null;
  }
  return (
    <ResponseDialog {...props} action={dialog.action} request={request} commands={state.commands} />
  );
}

function RequestCard({
  covered,
  request,
  view,
  copy,
  language,
  teamName,
  refreshFailed,
  onOpen,
  renderWalkover,
}: {
  readonly covered: boolean;
  readonly request: ScheduleChangeRequestDto;
  readonly view: EncounterViewDto;
  readonly copy: RescheduleCopy;
  readonly language: MobileLanguage;
  readonly teamName: (teamId: string) => string;
  readonly refreshFailed: boolean;
  readonly onOpen: (dialog: OpenDialog) => void;
  readonly renderWalkover?: WalkoverAction;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const at = (instant: string) =>
    formatCompetitionInstant(instant, view.competition.timeZone, language);
  const proposal = currentScheduleChangeProposal(request);
  const scope =
    request.scope.type === "entire_encounter"
      ? copy.scopeEncounter
      : copy.scopeSlot(request.scope.officialSlot);
  const summary = scheduleChangeSummary(request, view);
  const proposer = teamName(proposal.proposedByTeamId);
  const sentence =
    summary.kind === "pending"
      ? copy.summary.pending(proposer, scope, at(summary.from), at(summary.to))
      : summary.kind === "applied"
        ? copy.summary.applied(scope, at(summary.from), at(summary.to))
        : copy.summary.closed(proposer, scope, at(summary.to));
  const offered = offeredScheduleChangeResponses(request);
  const blocked = blockedScheduleChangeReasons(request);
  const respondAs = request.respondAs;
  const responder = respondAs
    ? respondAs.authority === "organizer"
      ? copy.organizer
      : teamName(respondAs.teamId)
    : null;
  const deadline = at(proposal.responseDeadline);
  const canResolve = canResolveScheduleChange(request) && !refreshFailed;

  const resolution =
    historyOpen && request.status === "resolved_by_organizer"
      ? request.actions.find((action) => action.toVersion === request.version)
      : undefined;
  const details = covered ? null : (
    <>
      <View style={{ gap: theme.spacing[2] }}>
        <Text role="label" color={request.status === "escalated" ? "warning" : "muted-foreground"}>
          {copy.status[request.status]}
        </Text>
        <Text>{sentence}</Text>
        {request.status === "open" ? (
          <Text>{copy.respondBy(deadline)}</Text>
        ) : (
          <Text role="caption" color="muted-foreground">
            {copy.deadline(deadline)}
          </Text>
        )}
        <Text color="muted-foreground">{proposal.reason}</Text>
      </View>
      {offered.length > 0 ? (
        <View style={{ gap: theme.spacing[2] }}>
          {responder ? <Text role="label">{copy.respondAs(responder)}</Text> : null}
          {offered.map((action) => (
            <Button
              key={action}
              variant={action === "accept" ? "primary" : "outline"}
              label={copy.actions[action].open}
              onPress={() =>
                onOpen({
                  kind: "respond",
                  requestId: request.id,
                  action,
                  responder: draftResponder(request, action, view),
                })
              }
            />
          ))}
        </View>
      ) : null}
      {blocked.map((reason) => (
        <Text key={reason} role="caption" color="muted-foreground">
          {copy.blocked[reason]}
        </Text>
      ))}
      {canResolve ? (
        <Button
          variant="secondary"
          label={copy.resolve}
          onPress={() => onOpen({ kind: "resolve", requestId: request.id })}
        />
      ) : request.status === "escalated" && !request.allowedActions.includes("resolve") ? (
        <Text role="caption" color="muted-foreground">
          {copy.noPermission}
        </Text>
      ) : null}
      <Button
        variant="ghost"
        label={historyOpen ? copy.hideHistory : copy.history}
        accessibilityState={{ expanded: historyOpen }}
        onPress={() => setHistoryOpen((value) => !value)}
      />
      {historyOpen ? (
        <ScheduleChangeHistory request={request} copy={copy} at={at} teamName={teamName} />
      ) : null}
    </>
  );
  return (
    <Card>
      {details}
      {resolution?.kind !== "schedule_change_expired" &&
      resolution?.resolution?.outcome === "walkover_intended"
        ? renderWalkover?.(request.id, resolution.resolution.winningTeamId)
        : null}
    </Card>
  );
}
