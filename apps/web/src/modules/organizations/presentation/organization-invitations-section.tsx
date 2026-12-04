import { useId, useState } from "react";
import {
  organizationInvitationStatusSchema,
  type OrganizationInvitationDto,
  type OrganizationInvitationStatusDto,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  applyStyles,
  Badge,
  Button,
  Caption,
  Card,
  CardContent,
  CardHeader,
  ChoiceGroup,
  ChoiceGroupItem,
  Heading,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  MembersEmptyState,
  MembersRefreshNotice,
  MembersSectionFeedback,
} from "./organization-members-feedback.tsx";
import {
  formatMemberDate,
  invitationReference,
  type MembersSectionState,
} from "./organization-members-model.ts";
import { styles } from "./organization-members-sections.styles.ts";

/** Anchor the retired `/orgs/:orgId/invitations` URL lands on. */
export const INVITATIONS_SECTION_ID = "invitations";

export type OrganizationInvitationsSectionProps = {
  readonly state: MembersSectionState<OrganizationInvitationDto>;
  readonly status: OrganizationInvitationStatusDto;
  readonly onStatusChange: (status: OrganizationInvitationStatusDto) => void;
  /** Rejects with the API error so the dialog can explain why the invitation stayed. */
  readonly onRevoke: (invitationId: string) => Promise<void>;
  /** Older pages of the same status; omitted when everything is already listed. */
  readonly more?: InvitationsMoreState;
};

export type InvitationsMoreState =
  | { readonly kind: "none" }
  | { readonly kind: "available"; readonly load: () => void }
  | { readonly kind: "pending" }
  | { readonly kind: "error"; readonly retry: () => void };

const sectionStyles = stylex.create({
  filters: { display: "flex", flexWrap: "wrap", gap: "0.5rem" },
  actions: { width: "8rem", textAlign: "end" },
  dialogBody: { display: "flex", flexDirection: "column", gap: "1rem", marginTop: "1rem" },
  more: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem" },
});

function recipientText(invitation: OrganizationInvitationDto, t: Translator): string {
  return invitation.email ?? t("organizations.members.invitations.link");
}

function usageText(invitation: OrganizationInvitationDto, t: Translator): string | null {
  if (invitation.redeemPolicy !== "multi") return null;
  const used = invitation.redeemedCount;
  return invitation.maxRedemptions === null
    ? t("organizations.members.invitations.usesUnlimited", { used })
    : t("organizations.members.invitations.uses", { used, max: invitation.maxRedemptions });
}

export function OrganizationInvitationsSection({
  state,
  status,
  onStatusChange,
  onRevoke,
  more = { kind: "none" },
}: OrganizationInvitationsSectionProps) {
  const { t, locale } = useI18n();
  const headingId = useId();
  const [revoking, setRevoking] = useState<OrganizationInvitationDto | null>(null);
  const [revoked, setRevoked] = useState(false);
  const actionsCell = applyStyles(sectionStyles.actions);
  const showFilters = state.kind !== "denied" && state.kind !== "unavailable";

  function changeStatus(next: OrganizationInvitationStatusDto) {
    setRevoked(false);
    onStatusChange(next);
  }

  return (
    <Card
      aria-labelledby={headingId}
      id={INVITATIONS_SECTION_ID}
      {...applyStyles(styles.panel, styles.history)}
    >
      <CardHeader className={styles.header}>
        <Heading className={typography.title} id={headingId}>
          {t("organizations.members.invitations.title")}
        </Heading>
        <Caption>{t("organizations.members.invitations.description")}</Caption>
      </CardHeader>
      <CardContent className={styles.content}>
        {showFilters ? (
          <ChoiceGroup<OrganizationInvitationStatusDto>
            aria-label={t("organizations.members.invitations.statusFilter")}
            className={sectionStyles.filters}
            onValueChange={changeStatus}
            value={status}
          >
            {organizationInvitationStatusSchema.options.map((option) => (
              <ChoiceGroupItem appearance="pill" key={option} value={option}>
                {t(`organizations.members.invitations.status.${option}`)}
              </ChoiceGroupItem>
            ))}
          </ChoiceGroup>
        ) : null}
        {revoked ? (
          <Caption role="status">{t("organizations.members.invitations.revoked")}</Caption>
        ) : null}
        {state.kind !== "data" ? (
          <MembersSectionFeedback area="invitations" state={state} />
        ) : (
          <>
            <MembersRefreshNotice state={state} />
            {state.items.length === 0 ? (
              status === "pending" ? (
                <MembersEmptyState
                  title={t("organizations.members.invitations.emptyTitle")}
                  description={t("organizations.members.invitations.empty")}
                  icon={<EnvelopeSimpleIcon aria-hidden="true" {...applyStyles(styles.icon)} />}
                />
              ) : (
                <MembersEmptyState
                  title={t("organizations.members.invitations.noMatches", {
                    status: t(`organizations.members.invitations.status.${status}`),
                  })}
                  description={t("organizations.members.invitations.noMatchesHint")}
                  action={
                    <Button onClick={() => changeStatus("pending")} type="button" variant="outline">
                      {t("organizations.members.invitations.showPending")}
                    </Button>
                  }
                />
              )
            ) : (
              <Table
                aria-labelledby={headingId}
                containerClassName={styles.tableContainer}
                containerLabelledBy={headingId}
                dense
                {...applyStyles(styles.table)}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">
                      {t("organizations.members.invitations.recipient")}
                    </TableHead>
                    <TableHead scope="col">{t("organizations.members.roleFilter")}</TableHead>
                    <TableHead scope="col">
                      {t("organizations.members.invitations.createdAt")}
                    </TableHead>
                    <TableHead scope="col">
                      {t("organizations.members.invitations.expiresAt")}
                    </TableHead>
                    {status === "pending" ? (
                      <TableHead
                        className={actionsCell.className}
                        scope="col"
                        style={actionsCell.style}
                      >
                        {t("organizations.members.actions")}
                      </TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {state.items.map((invitation) => {
                    const usage = usageText(invitation, t);
                    return (
                      <TableRow key={invitation.id}>
                        <TableCell>
                          <div {...applyStyles(styles.copy)}>
                            <span {...applyStyles(styles.name)}>
                              {recipientText(invitation, t)}
                            </span>
                            <Caption {...applyStyles(styles.secondary)}>
                              {t("organizations.members.invitations.reference", {
                                reference: invitationReference(invitation.id),
                              })}
                            </Caption>
                            {usage ? (
                              <Caption {...applyStyles(styles.secondary)}>{usage}</Caption>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge>{t(`shell.workspace.role.${invitation.role}`)}</Badge>
                        </TableCell>
                        <TableCell>
                          <time dateTime={invitation.createdAt} {...applyStyles(styles.date)}>
                            {formatMemberDate(invitation.createdAt, locale, true)}
                          </time>
                        </TableCell>
                        <TableCell>
                          <time dateTime={invitation.expiresAt} {...applyStyles(styles.date)}>
                            {formatMemberDate(invitation.expiresAt, locale)}
                          </time>
                        </TableCell>
                        {status === "pending" ? (
                          <TableCell className={actionsCell.className} style={actionsCell.style}>
                            {invitation.status === "pending" ? (
                              <Button
                                aria-label={t("organizations.members.invitations.revokeFor", {
                                  recipient: recipientText(invitation, t),
                                  reference: invitationReference(invitation.id),
                                })}
                                onClick={() => {
                                  setRevoked(false);
                                  setRevoking(invitation);
                                }}
                                type="button"
                                variant="outline"
                              >
                                {t("organizations.members.invitations.revoke")}
                              </Button>
                            ) : null}
                          </TableCell>
                        ) : null}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            <InvitationsMore more={more} />
          </>
        )}
      </CardContent>
      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        open={revoking !== null}
      >
        <AlertDialogContent className={styles.mediumText}>
          {revoking ? (
            <RevokeInvitationForm
              // A fresh form per invitation drops the previous failure and pending state.
              key={revoking.id}
              invitation={revoking}
              onClose={() => setRevoking(null)}
              onRevoke={async () => {
                await onRevoke(revoking.id);
                setRevoked(true);
              }}
            />
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function InvitationsMore({ more }: { readonly more: InvitationsMoreState }) {
  const { t } = useI18n();
  switch (more.kind) {
    case "none":
      return null;
    case "error":
      return (
        <div role="alert" {...applyStyles(sectionStyles.more)}>
          <Caption>{t("organizations.members.invitations.moreFailed")}</Caption>
          <Button onClick={more.retry} type="button" variant="outline">
            {t("organizations.members.invitations.retryMore")}
          </Button>
        </div>
      );
    case "available":
    case "pending":
      return (
        <div {...applyStyles(sectionStyles.more)}>
          <Button
            aria-busy={more.kind === "pending" || undefined}
            disabled={more.kind === "pending"}
            onClick={more.kind === "available" ? more.load : undefined}
            type="button"
            variant="outline"
          >
            {more.kind === "pending"
              ? t("organizations.members.invitations.loadingMore")
              : t("organizations.members.invitations.showMore")}
          </Button>
        </div>
      );
    default: {
      const exhaustive: never = more;
      return exhaustive;
    }
  }
}

function RevokeInvitationForm({
  invitation,
  onClose,
  onRevoke,
}: {
  readonly invitation: OrganizationInvitationDto;
  readonly onClose: () => void;
  readonly onRevoke: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function submit() {
    if (pending) return;
    setFailure(null);
    setPending(true);
    try {
      await onRevoke();
      onClose();
    } catch (cause) {
      setFailure(cause instanceof FutrobApiError ? t.error(cause.code) : t("errors.fallback"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      aria-busy={pending}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <AlertDialogHeader>
        <AlertDialogTitle>{t("organizations.members.invitations.revokeTitle")}</AlertDialogTitle>
        <AlertDialogDescription>
          {invitation.email
            ? t("organizations.members.invitations.revokeEmail", {
                email: invitation.email,
                reference: invitationReference(invitation.id),
              })
            : t("organizations.members.invitations.revokeLink", {
                reference: invitationReference(invitation.id),
              })}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {failure ? (
        <div {...applyStyles(sectionStyles.dialogBody)}>
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        </div>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={pending} render={<Button variant="ghost" />}>
          {t("common.cancel")}
        </AlertDialogCancel>
        <Button disabled={pending} type="submit" variant="destructive">
          {pending
            ? t("organizations.members.invitations.revoking")
            : t("organizations.members.invitations.revokeConfirm")}
        </Button>
      </AlertDialogFooter>
    </form>
  );
}
