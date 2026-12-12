"use client";

import { useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import type { CompetitionApplicationDto, CompetitionStatusDto } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  applyStyles,
  Button,
  Heading,
  Caption,
  Skeleton,
  Field,
  FieldLabel,
  Input,
  useExternalSync,
} from "@futrob/ui";
import { CompetitionsClientError } from "@/modules/competitions/presentation/competitions-browser-client.ts";
import {
  useApplyToCompetitionMutation,
  useMyCompetitionApplicationQuery,
} from "@/modules/competitions/presentation/competition-queries.ts";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { detailStyles } from "./explore-detail.styles.ts";
import { styles } from "./explore-competitions-page.styles.ts";

/** Viewer's own entry, or the self-service application form while registration is open. */
export function ExploreCompetitionApplication({
  competitionId,
  prefill = null,
  status,
  participating,
}: {
  readonly competitionId: string;
  /** From the landing handoff: the form takes focus with this team name filled in. */
  readonly prefill?: { readonly teamName: string } | null;
  readonly status: CompetitionStatusDto;
  readonly participating: boolean;
}) {
  const { t } = useI18n();
  const query = useMyCompetitionApplicationQuery(competitionId);
  const application = query.isSuccess ? query.data.application : null;
  if (application || participating)
    return (
      <>
        {application ? (
          <ApplicationStatus application={application} />
        ) : (
          <Heading>{t("player.competitions.explore.card.participating")}</Heading>
        )}
        {participating || application?.status === "approved" ? (
          <Button
            className={detailStyles.button}
            role="link"
            render={
              <Link params={{ competitionId }} to="/player/competitions/$competitionId/matches" />
            }
          >
            {t("player.competitions.viewMatches")}
          </Button>
        ) : null}
      </>
    );
  if (query.isPending)
    return (
      <Skeleton
        aria-label={t("player.competitions.detail.actionLoading")}
        role="status"
        className={styles.skeletonTitle}
      />
    );
  if (query.isError)
    return (
      <RetryAlert
        message={t("player.competitions.detail.applicationError")}
        retry={() => void query.refetch()}
        t={t}
      />
    );
  if (status !== "registration") return <Heading>{t("player.competitions.detail.closed")}</Heading>;
  return <ApplicationForm competitionId={competitionId} prefill={prefill} />;
}

function ApplicationForm({
  competitionId,
  prefill,
}: {
  readonly competitionId: string;
  readonly prefill: { readonly teamName: string } | null;
}) {
  const { t } = useI18n();
  const apply = useApplyToCompetitionMutation(competitionId);
  const [teamName, setTeamName] = useState(prefill?.teamName ?? "");
  const teamNameRef = useRef<HTMLInputElement>(null);
  const handedOff = prefill !== null;
  // The landing «Unirme» lands here to apply; take the visitor straight to the team name.
  useExternalSync(() => {
    if (handedOff) teamNameRef.current?.focus();
  }, [handedOff]);
  const [creationKey] = useState(() => crypto.randomUUID());
  const trimmed = teamName.trim();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmed || apply.isPending) return;
    apply.mutate({ teamName: trimmed, creationKey });
  }

  return (
    <>
      <div>
        <Heading>{t("player.competitions.apply.title")}</Heading>
        <Caption>{t("player.competitions.apply.description")}</Caption>
      </div>
      <form onSubmit={submit} {...applyStyles(styles.applyForm)}>
        <Field {...applyStyles(styles.applyField)}>
          <FieldLabel htmlFor="competition-apply-team-name">
            {t("player.competitions.apply.teamName")}
          </FieldLabel>
          <Input
            autoComplete="off"
            id="competition-apply-team-name"
            maxLength={120}
            onChange={(event) => setTeamName(event.target.value)}
            ref={teamNameRef}
            required
            value={teamName}
          />
        </Field>
        <Button disabled={!trimmed || apply.isPending} type="submit">
          {apply.isPending
            ? t("player.competitions.apply.submitting")
            : t("player.competitions.apply.submit")}
        </Button>
      </form>
      {apply.isError ? (
        <p role="alert" {...applyStyles(styles.applyError)}>
          {t(applyErrorKey(apply.error))}
        </p>
      ) : null}
    </>
  );
}

function ApplicationStatus({ application }: { readonly application: CompetitionApplicationDto }) {
  const { t } = useI18n();
  const team = application.teamName;
  switch (application.status) {
    case "pending":
      return (
        <Alert role="status" variant="info">
          <AlertTitle>{t("player.competitions.apply.status.pending.title")}</AlertTitle>
          <AlertDescription>
            {t("player.competitions.apply.status.pending.description", { team })}
          </AlertDescription>
        </Alert>
      );
    case "approved":
      return (
        <Alert role="status" variant="success">
          <AlertTitle>{t("player.competitions.apply.status.approved.title")}</AlertTitle>
          <AlertDescription>
            {t("player.competitions.apply.status.approved.description", { team })}
          </AlertDescription>
        </Alert>
      );
    case "rejected":
      return (
        <Alert role="status" variant="warning">
          <AlertTitle>{t("player.competitions.apply.status.rejected.title")}</AlertTitle>
          <AlertDescription>
            {t("player.competitions.apply.status.rejected.description", { team })}
          </AlertDescription>
        </Alert>
      );
    default: {
      const _exhaustive: never = application.status;
      return _exhaustive;
    }
  }
}

function applyErrorKey(error: Error): ParameterlessMessageKey {
  if (error instanceof CompetitionsClientError) {
    if (error.code === "competitions.registration_closed") {
      return "player.competitions.apply.error.closed";
    }
    if (error.code === "teams.roster_competition_conflict") {
      return "player.competitions.apply.error.conflict";
    }
  }
  return "player.competitions.apply.error";
}
