import { useState } from "react";
import type { CreateOrganizationInvitationRequest } from "@futrob/api-contracts";
import { organizationInviteRoleSchema } from "@futrob/api-contracts";
import { CheckIcon, CopyIcon, UserPlusIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Dialog,
  DialogClose,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@futrob/ui";
import { FutrobApiError } from "@futrob/sdk";
import { useCopyFeedback } from "@/shared/presentation/use-copy-feedback.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { buildInvitationShareUrl } from "./invitation-share-url.ts";
import { invitationReference } from "./organization-members-model.ts";
import { useCreateOrganizationInvitationMutation } from "./organization-queries.ts";
import { styles as memberStyles } from "./organization-members-sections.styles.ts";
import { PlanUpsellAlert } from "@/modules/billing/presentation/plan-upsell-alert.tsx";

const styles = stylex.create({
  fields: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
    minWidth: 0,
  },
});

export function OrganizationMemberInvitationDialog({
  organizationId,
  disabled,
}: {
  readonly organizationId: string;
  readonly disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Dialog>
      <DialogTrigger
        disabled={disabled}
        render={<Button dense aria-label={t("organizations.members.invite")} />}
      >
        <UserPlusIcon aria-hidden="true" />
        <span {...applyStyles(memberStyles.fullLabel)}>{t("organizations.members.invite")}</span>
        <span {...applyStyles(memberStyles.shortLabel)}>
          {t("organizations.members.inviteShort")}
        </span>
      </DialogTrigger>
      <DialogContent closeLabel={t("common.close")} className={memberStyles.mediumText}>
        <OrganizationMemberInvitationForm organizationId={organizationId} />
      </DialogContent>
    </Dialog>
  );
}

function OrganizationMemberInvitationForm({ organizationId }: { readonly organizationId: string }) {
  const { t } = useI18n();
  const [role, setRole] = useState<CreateOrganizationInvitationRequest["role"]>("member");
  const invitation = useCreateOrganizationInvitationMutation(organizationId);
  const { copyToClipboard, isCopied } = useCopyFeedback({ failure: "inline" });
  const [copyFailed, setCopyFailed] = useState(false);
  const roleItems = [
    { value: "member", label: t("shell.workspace.role.member") },
    { value: "staff", label: t("shell.workspace.role.staff") },
  ];
  const created = invitation.data
    ? {
        url: buildInvitationShareUrl(invitation.data.token),
        reference: invitationReference(invitation.data.invitationId),
      }
    : null;
  const medium = applyStyles(memberStyles.mediumText);

  async function copyInvitation() {
    if (created) setCopyFailed(!(await copyToClipboard(created.url)));
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("organizations.members.invite")}</DialogTitle>
        <DialogDescription>{t("organizations.members.inviteDescription")}</DialogDescription>
      </DialogHeader>
      <DialogBody>
        <div {...applyStyles(styles.fields)}>
          {invitation.error instanceof FutrobApiError && invitation.error.status === 402 ? (
            <PlanUpsellAlert code={invitation.error.code} organizationId={organizationId} />
          ) : invitation.isError ? (
            <Alert variant="destructive">
              <AlertDescription>{t("organizations.members.inviteFailed")}</AlertDescription>
            </Alert>
          ) : null}
          {created ? (
            <>
              <Alert variant="success">
                <AlertDescription>
                  {t("organizations.members.inviteCreated", { reference: created.reference })}
                </AlertDescription>
              </Alert>
              <Field name="organization-invitation-link">
                <FieldLabel>{t("organizations.members.inviteLink")}</FieldLabel>
                <Input readOnly value={created.url} />
                <FieldDescription>{t("organizations.members.inviteLinkHint")}</FieldDescription>
              </Field>
              {copyFailed ? (
                <Alert variant="destructive">
                  <AlertDescription>{t("organizations.members.copyFailed")}</AlertDescription>
                </Alert>
              ) : null}
            </>
          ) : (
            <Field name="organization-invitation-role">
              <FieldLabel>{t("organizations.members.role")}</FieldLabel>
              <Select
                disabled={invitation.isPending}
                items={roleItems}
                onValueChange={(value) => {
                  const parsed = organizationInviteRoleSchema.safeParse(value);
                  if (parsed.success) setRole(parsed.data);
                }}
                value={role}
              >
                <SelectTrigger dense>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className={medium.className} style={medium.style}>
                  {roleItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>
                {t(
                  role === "member"
                    ? "organizations.members.memberHint"
                    : "organizations.members.staffHint",
                )}
              </FieldDescription>
            </Field>
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        <DialogClose render={<Button dense variant="ghost" />}>
          {created ? t("organizations.members.done") : t("common.cancel")}
        </DialogClose>
        {created ? (
          <Button dense onClick={() => void copyInvitation()} type="button">
            {isCopied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
            {t("organizations.members.copy")}
          </Button>
        ) : (
          <Button
            dense
            disabled={invitation.isPending}
            onClick={() => invitation.mutate({ role, redeemPolicy: "single" })}
            type="button"
          >
            {t(
              invitation.isPending
                ? "organizations.members.creating"
                : "organizations.members.createLink",
            )}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
