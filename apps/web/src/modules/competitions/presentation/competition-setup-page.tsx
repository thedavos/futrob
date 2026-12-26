"use client";

import { useState } from "react";
import { Alert, AlertDescription, applyStyles } from "@futrob/ui";
import type {
  CompetitionDraftDto,
  CompetitionFormatDto,
  CompetitionMatchRulesDto,
  UpdateCompetitionDraftRequest,
} from "@futrob/api-contracts";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { DirtyFormGuard } from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { useCompetitionTeamClubNamesQuery } from "@/modules/teams/presentation/competition-team-queries.ts";
import {
  FormatStep,
  InformationStep,
  ParticipantsStep,
  ReviewStep,
  RulesStep,
} from "./competition-setup-steps.tsx";
import { FormatChangeConfirmDialog } from "./competition-format-change-dialog.tsx";
import { CompetitionSetupActionBarRegistration } from "./competition-setup-action-bar.tsx";
import { competitionPlatformLabel } from "./competition-draft-meta.ts";
import { PlanUpsellAlert } from "@/modules/billing/presentation/plan-upsell-alert.tsx";
import { CompetitionsClientError } from "./competitions-browser-client.ts";
import { PageAlert } from "./competition-setup-fields.tsx";
import {
  CompetitionSetupLoadingStatus,
  CompetitionSetupSkeleton,
} from "./competition-setup-skeleton.tsx";
import { styles } from "./competition-setup-page.styles.ts";
import { draftKey, savedDraftInput, toUpdateInput } from "./competition-setup-draft.ts";
import { useCompetitionEntryInvitations } from "./entry-invitations/use-competition-entry-invitations.tsx";
import {
  profileFieldsFromCompetition,
  toTeamsAndSchedule,
  validateCompetitionProfileFields,
  type CompetitionProfileFieldError,
  type CompetitionProfileFieldsValue,
} from "./competition-profile-fields-value.ts";
import {
  useCompetitionDraftQuery,
  useCompetitionParticipantsQuery,
  useOrganizationTeamsQuery,
  usePublishCompetitionMutation,
  useCompetitionRegistrationMutation,
  useUpdateCompetitionCoverMutation,
  useRemoveCompetitionParticipantMutation,
  useUpdateCompetitionDraftMutation,
} from "./competition-queries.ts";

import {
  SetupNavigation,
  steps,
  type CompetitionSetupStep,
} from "./competition-setup-navigation.tsx";
import type { Legs } from "./competition-format-copy.ts";
export type { CompetitionSetupStep } from "./competition-setup-navigation.tsx";
/**
 * How "Continuar" leaves each step. Every save sends the whole form, so a failed background save
 * is repaired by the next one; rules wait for the server because it rejects rules the form allows.
 */
const continueSave = {
  information: "background",
  format: "background",
  rules: "confirmed",
  participants: "none",
  review: "none",
} as const satisfies Record<CompetitionSetupStep, "background" | "confirmed" | "none">;
const SETUP_CAPABILITIES = {
  update: COMPETITION_PERMISSION.update,
  manageParticipants: COMPETITION_PERMISSION.participantsManage,
  publish: COMPETITION_PERMISSION.publish,
  inviteTeams: COMPETITION_PERMISSION.invitationsManage,
} as const;

export function CompetitionSetupPage({
  organizationId,
  competitionId,
  currentStep,
  onStepChange,
}: Readonly<{
  organizationId: string;
  competitionId: string;
  currentStep: CompetitionSetupStep;
  onStepChange: (step: CompetitionSetupStep) => void;
}>) {
  const { t } = useI18n();
  const draftQuery = useCompetitionDraftQuery(organizationId, competitionId);
  const participantsQuery = useCompetitionParticipantsQuery(organizationId, competitionId);
  const teamsQuery = useOrganizationTeamsQuery(organizationId);
  const clubNames = useCompetitionTeamClubNamesQuery(organizationId, competitionId);
  const update = useUpdateCompetitionDraftMutation(organizationId, competitionId);
  const remove = useRemoveCompetitionParticipantMutation(organizationId, competitionId);
  const publish = usePublishCompetitionMutation(organizationId, competitionId);
  const registration = useCompetitionRegistrationMutation(organizationId, competitionId);
  const coverUpdate = useUpdateCompetitionCoverMutation(organizationId, competitionId);
  const [profile, setProfile] = useState<CompetitionProfileFieldsValue | null>(null);
  const [profileError, setProfileError] = useState<CompetitionProfileFieldError | null>(null);
  const caps = useCapabilities({ organizationId, competitionId }, SETUP_CAPABILITIES);
  const [form, setForm] = useState<UpdateCompetitionDraftRequest | null>(null);
  const [continueInput, setContinueInput] = useState<UpdateCompetitionDraftRequest | null>(null);
  // The preview belongs to this editing session, not the persisted competition rules.
  const [expectedTeams, setExpectedTeams] = useState("8");
  const [legs, setLegs] = useState<Legs>("double");
  const [pendingFormat, setPendingFormat] = useState<CompetitionFormatDto | null>(null);
  const draft = draftQuery.data ?? null;
  // Keep dirty checks against the last confirmed draft so in-flight saves guard exits and rollbacks keep form edits.
  const savedKey = draft ? draftKey(savedDraftInput(draft)) : null;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null);
  const formKey =
    form !== null && profile !== null
      ? draftKey({ ...form, ...toTeamsAndSchedule(profile) })
      : null;

  if (draft && !update.isPending && savedKey !== confirmedKey) setConfirmedKey(savedKey);
  if (draft && !update.isPending && !update.isError && savedKey !== loadedKey) {
    if (formKey === null || formKey === loadedKey) {
      setForm(toUpdateInput(draft));
      setProfile(profileFieldsFromCompetition(draft.competition));
    }
    setLoadedKey(savedKey);
  }
  const clubs = clubNames.data ?? {};
  const approvedParticipantCount =
    participantsQuery.data?.participants.filter((entry) => entry.status === "approved").length ?? 0;
  const canUpdate = caps.update;
  const canManageParticipants = caps.manageParticipants;
  const canPublish = caps.publish;
  const status = draft?.competition.status;
  const manualResults = draft?.competition.resultSource === "manual";
  const registrationOpen = status === "registration";
  const readOnly = status !== "draft" || !canUpdate;
  const participantsLocked = status !== "draft" && status !== "registration";
  // Steps share one route, so moving between them keeps the draft; leaving the wizard asks.
  const comparisonKey = confirmedKey ?? savedKey;
  const dirty =
    !readOnly &&
    formKey !== null &&
    comparisonKey !== null &&
    (formKey !== comparisonKey || update.isPending);
  const confirmingContinue = update.isPending && update.variables === continueInput;
  const busy =
    confirmingContinue || remove.isPending || publish.isPending || registration.isPending;
  const error =
    update.error ?? remove.error ?? publish.error ?? registration.error ?? coverUpdate.error;
  const invitations = useCompetitionEntryInvitations({
    organizationId,
    competitionId,
    competition: draft?.competition ?? { name: "", platform: "pc" },
    canInvite: caps.inviteTeams && draft !== null,
    participantsLocked,
  });

  function savedInput(): UpdateCompetitionDraftRequest | null {
    if (!form || !profile) return null;
    const invalid = validateCompetitionProfileFields(profile);
    if (invalid) {
      setProfileError(invalid);
      if (currentStep !== "information") onStepChange("information");
      return null;
    }
    return { ...form, ...toTeamsAndSchedule(profile) };
  }
  function save() {
    const input = readOnly ? null : savedInput();
    if (input) update.mutate(input);
  }
  function discardEdits() {
    if (!draft) return;
    setForm(toUpdateInput(draft));
    setProfile(profileFieldsFromCompetition(draft.competition));
    setProfileError(null);
  }
  function continueNext() {
    const mode = readOnly ? "none" : continueSave[currentStep];
    if (mode === "none") return move(1);
    const input = savedInput();
    if (!input) return;
    if (mode === "confirmed") {
      setContinueInput(input);
      return update.mutate(input, { onSuccess: () => move(1) });
    }
    // A failed background save leaves the draft dirty, so it is still guarded and saved next time.
    update.mutate(input);
    move(1);
  }
  function move(delta: -1 | 1) {
    const index = steps.indexOf(currentStep);
    const next = steps[index + delta];
    if (next) onStepChange(next);
  }

  if (draftQuery.isError) {
    return (
      <>
        <CompetitionSetupLoadingStatus active={false} />
        <PageAlert>{t("competitions.setup.loadFailed")}</PageAlert>
      </>
    );
  }
  if (!draft || !form) {
    return (
      <>
        <CompetitionSetupLoadingStatus active />
        <CompetitionSetupSkeleton />
      </>
    );
  }

  return (
    <>
      <CompetitionSetupLoadingStatus active={false} />
      <main {...applyStyles(styles.main)}>
        <DirtyFormGuard dirty={dirty} onDiscard={discardEdits} />
        <SetupNavigation
          name={form.name.trim() || draft.competition.name}
          status={t(setupStatusKey(status))}
          registrationOpen={registrationOpen}
          currentStep={currentStep}
          onStepChange={onStepChange}
          busy={busy}
          minimumMet={approvedParticipantCount >= draft.competition.teams.min}
        />
        <div {...applyStyles(styles.body)}>
          {registrationOpen ? (
            <Alert>
              <AlertDescription>{t("competitions.setup.registrationOpenNotice")}</AlertDescription>
            </Alert>
          ) : null}
          {error instanceof CompetitionsClientError && error.status === 402 ? (
            <PlanUpsellAlert code={error.code} organizationId={organizationId} />
          ) : error ? (
            <PageAlert>{t("competitions.setup.saveFailed")}</PageAlert>
          ) : null}
          {currentStep === "information" ? (
            <InformationStep
              disabled={readOnly}
              form={form}
              onChange={(patch) => setForm({ ...form, ...patch })}
              profile={
                profile
                  ? {
                      coverDisabled: !canUpdate || status === "archived" || coverUpdate.isPending,
                      fieldError: profileError,
                      onChange: (patch) => {
                        setProfile({ ...profile, ...patch });
                        if (patch.cover)
                          coverUpdate.mutate(patch.cover, {
                            onError: () =>
                              setProfile((current) =>
                                current ? { ...current, cover: draft.competition.cover } : current,
                              ),
                          });
                      },
                      onClearFieldError: () => setProfileError(null),
                      value: profile,
                    }
                  : null
              }
            />
          ) : null}
          {currentStep === "format" ? (
            <FormatStep
              expectedTeams={expectedTeams}
              legs={legs}
              onExpectedTeams={setExpectedTeams}
              onLegs={setLegs}
              disabled={readOnly}
              form={form}
              onFormatChange={(next) => {
                if (next === form.format) return;
                setPendingFormat(next);
              }}
              onRulesChange={(rules) => setForm({ ...form, rules })}
            />
          ) : null}
          {currentStep === "rules" ? (
            <RulesStep
              disabled={readOnly}
              form={form}
              onChange={(rules) => setForm({ ...form, rules })}
            />
          ) : null}
          {currentStep === "participants" && dirty && canPublish && !update.isPending ? (
            <Alert>
              <AlertDescription>{t("competitions.setup.registration.unsaved")}</AlertDescription>
            </Alert>
          ) : null}
          {currentStep === "participants" ? (
            <ParticipantsStep
              capacity={draft.competition.teams}
              clubs={manualResults ? null : clubs}
              clubsPending={clubNames.isPending}
              disabled={participantsLocked || busy || !canManageParticipants}
              invite={invitations.invite}
              onRemove={(id: string) => remove.mutateAsync(id)}
              participants={participantsQuery.data?.participants ?? []}
              platformLabel={competitionPlatformLabel(draft.competition.platform)}
              removingEntryId={remove.isPending ? remove.variables : null}
              sentInvitations={invitations.sentInvitations}
              teams={teamsQuery.data?.teams ?? []}
            />
          ) : null}
          {invitations.dialog}
          <FormatChangeConfirmDialog
            onCancel={() => setPendingFormat(null)}
            onConfirm={() => {
              if (!pendingFormat) return;
              setForm({
                ...form,
                format: pendingFormat,
                rules: rulesForFormat(pendingFormat),
              });
              setPendingFormat(null);
            }}
            open={pendingFormat !== null}
          />
          {currentStep === "review" ? (
            <ReviewStep
              draft={draft}
              dirty={dirty}
              onEdit={onStepChange}
              participants={participantsQuery.data?.participants ?? []}
              teams={teamsQuery.data?.teams ?? []}
            />
          ) : null}
        </div>
        <CompetitionSetupActionBarRegistration
          busy={busy}
          canContinue={currentStep !== "review"}
          canGoBack={currentStep !== "information"}
          canSave={!readOnly}
          dirty={dirty}
          onBack={() => move(-1)}
          onContinue={continueNext}
          onSave={save}
          publish={
            currentStep === "review" && !participantsLocked && canPublish
              ? {
                  disabled: dirty || approvedParticipantCount < draft.competition.teams.min,
                  label: t(
                    publish.isPending
                      ? "competitions.setup.publishing"
                      : "competitions.setup.publish",
                  ),
                  onPublish: () => void publish.mutateAsync(),
                }
              : undefined
          }
          registration={
            (currentStep === "participants" || currentStep === "review") &&
            !participantsLocked &&
            canPublish
              ? {
                  disabled: dirty,
                  pending: registration.isPending,
                  label: t(registrationKey(registrationOpen, registration.isPending)),
                  onRegistration: () =>
                    void registration.mutateAsync(registrationOpen ? "close" : "open"),
                }
              : undefined
          }
          saving={update.isPending ? (confirmingContinue ? "continue" : "draft") : null}
          step={steps.indexOf(currentStep) + 1}
          total={steps.length}
        />
      </main>
    </>
  );
}

function setupStatusKey(
  status: CompetitionDraftDto["competition"]["status"] | undefined,
): ParameterlessMessageKey {
  if (status === "draft" || status === undefined) return "competitionRules.status.draft";
  if (status === "registration") return "competitionRules.status.registration";
  return "competitionRules.status.published";
}

function registrationKey(open: boolean, pending: boolean): ParameterlessMessageKey {
  if (open)
    return pending
      ? "competitions.setup.registration.closing"
      : "competitions.setup.registration.close";
  return pending
    ? "competitions.setup.registration.opening"
    : "competitions.setup.registration.open";
}

function rulesForFormat(format: CompetitionFormatDto): UpdateCompetitionDraftRequest["rules"] {
  const regularStage = format === "knockout" ? null : defaultRules(1, "independent_matches");
  const knockoutStage =
    format === "league" || format === "swiss" ? null : defaultRules(2, "aggregate_score");
  return { regularStage, knockoutStage, maxRosterSize: null };
}
function defaultRules(
  officialMatchesPerEncounter: 1 | 2,
  resolutionMode: CompetitionMatchRulesDto["resolutionMode"],
): CompetitionMatchRulesDto {
  return {
    officialMatchesPerEncounter,
    resolutionMode,
    winPoints: 3,
    drawPoints: 1,
    lossPoints: 0,
    allowRescheduling: true,
    maxReschedulesPerTeam: 2,
    minimumRescheduleNoticeHours: 4,
    rescheduleProposalExpiryHours: 12,
    rescheduleRequiresOpponentApproval: true,
    rescheduleRequiresOrganizerApproval: false,
  };
}
