import { LoadMore } from "@/shared/presentation/pagination/load-more.tsx";
import { useState } from "react";
import {
  organizationInvitationStatusSchema,
  type OrganizationInvitationDto,
  type OrganizationInvitationStatusDto,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { EnvelopeSimpleIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import { sectionStyles } from "./organization-invitations-section.styles.ts";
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
  ChoiceGroup,
  ChoiceGroupItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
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

  const [revoking, setRevoking] = useState<OrganizationInvitationDto | null>(null);
  const [revoked, setRevoked] = useState(false);

  const showFilters = state.kind !== "denied" && state.kind !== "unavailable";

  function changeStatus(next: OrganizationInvitationStatusDto) {
    setRevoked(false);
    onStatusChange(next);
  }

  return (
    <section
      id={INVITATIONS_SECTION_ID}
      aria-label={t("organizations.members.invitations.title")}
      {...applyStyles(styles.content)}
    >
      {showFilters ? (
        <ChoiceGroup<OrganizationInvitationStatusDto>
          aria-label={t("organizations.members.invitations.statusFilter")}
          className={sectionStyles.filters}
          onValueChange={changeStatus}
          value={status}
        >
          {organizationInvitationStatusSchema.options.map((option) => (
            <ChoiceGroupItem
              dense
              className={sectionStyles.filter}
              appearance="pill"
              key={option}
              value={option}
            >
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
                visual={EnvelopeSimpleIcon}
              />
            ) : (
              <MembersEmptyState
                visual="filtered"
                title={t("organizations.members.invitations.noMatches", {
                  status: t(`organizations.members.invitations.status.${status}`),
                })}
                description={t("organizations.members.invitations.noMatchesHint")}
                action={
                  <Button
                    dense
                    onClick={() => changeStatus("pending")}
                    type="button"
                    variant="outline"
                  >
                    {t("organizations.members.invitations.showPending")}
                  </Button>
                }
              />
            )
          ) : (
            <Table
              aria-label={t("organizations.members.invitations.title")}
              containerTabIndex={-1}
              className={sectionStyles.table}
            >
              <TableHeader className={sectionStyles.head}>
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
                    <TableHead className={sectionStyles.actions} scope="col">
                      {t("organizations.members.actions")}
                    </TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody className={sectionStyles.body}>
                {state.items.map((invitation) => {
                  const Icon = invitation.email ? EnvelopeSimpleIcon : LinkSimpleIcon;
                  const usage = usageText(invitation, t);
                  return (
                    <TableRow key={invitation.id} className={sectionStyles.row}>
                      <TableCell className={sectionStyles.cell}>
                        <div {...applyStyles(styles.identity)}>
                          <span {...applyStyles(sectionStyles.icon)}>
                            <Icon aria-hidden size={16} />
                          </span>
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
                        </div>
                      </TableCell>
                      <TableCell className={sectionStyles.meta}>
                        <Badge>{t(`shell.workspace.role.${invitation.role}`)}</Badge>
                      </TableCell>
                      <TableCell className={sectionStyles.meta}>
                        <span {...applyStyles(sectionStyles.label)}>
                          {t("organizations.members.invitations.createdAt")}{" "}
                        </span>
                        <time dateTime={invitation.createdAt}>
                          {formatMemberDate(invitation.createdAt, locale, true)}
                        </time>
                      </TableCell>
                      <TableCell className={sectionStyles.meta}>
                        <span {...applyStyles(sectionStyles.label)}>
                          {t("organizations.members.invitations.expiresAt")}{" "}
                        </span>
                        <time dateTime={invitation.expiresAt}>
                          {formatMemberDate(invitation.expiresAt, locale)}
                        </time>
                      </TableCell>
                      {status === "pending" ? (
                        <TableCell className={sectionStyles.actions}>
                          {invitation.status === "pending" ? (
                            <Button
                              dense
                              aria-label={t("organizations.members.invitations.revokeFor", {
                                recipient: recipientText(invitation, t),
                                reference: invitationReference(invitation.id),
                              })}
                              onClick={() => {
                                setRevoked(false);
                                setRevoking(invitation);
                              }}
                              type="button"
                              variant="ghost"
                              className={sectionStyles.revoke}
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
          <InvitationsMore more={more} count={state.items.length} />
        </>
      )}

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
    </section>
  );
}

function InvitationsMore({
  more,
  count,
}: {
  readonly more: InvitationsMoreState;
  readonly count: number;
}) {
  const { t } = useI18n();
  switch (more.kind) {
    case "none":
      return null;
    case "error":
      return (
        <div role="alert" {...applyStyles(sectionStyles.more)}>
          <Caption>{t("organizations.members.invitations.moreFailed")}</Caption>
          <Button dense onClick={more.retry} type="button" variant="outline">
            {t("organizations.members.invitations.retryMore")}
          </Button>
        </div>
      );
    case "available":
    case "pending":
      return (
        <LoadMore
          label={t("organizations.members.invitations.showMore")}
          loadingLabel={t("organizations.members.invitations.loadingMore")}
          summary={t("pagination.invitations", { count })}
          loading={more.kind === "pending"}
          onLoad={() => {
            if (more.kind === "available") more.load();
          }}
        />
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
      <AlertDialogHeader icon={<EnvelopeSimpleIcon size={21} />} tone="danger">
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
        <AlertDialogCancel disabled={pending} render={<Button dense variant="ghost" />}>
          {t("common.cancel")}
        </AlertDialogCancel>
        <Button dense disabled={pending} type="submit" variant="destructive">
          {pending
            ? t("organizations.members.invitations.revoking")
            : t("organizations.members.invitations.revokeConfirm")}
        </Button>
      </AlertDialogFooter>
    </form>
  );
}
