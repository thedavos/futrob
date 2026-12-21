"use client";

import { useState, type ReactNode } from "react";
import type { RosterMembershipRoleDto } from "@futrob/api-contracts";
import { rosterMembershipRoleSchema } from "@futrob/api-contracts";
import {
  applyStyles,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  type ButtonProps,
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
  Textarea,
} from "@futrob/ui";
import { PlusIcon, UserSwitchIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { runAction } from "@/shared/presentation/run-action.ts";
import { styles } from "./competition-team-actions.styles.ts";
import { InvitationLinkPanel } from "./invitation-link-panel.tsx";
import { ROSTER_ROLES, useRoleLabels } from "./roster-role-labels.ts";

export type CreateInvitationInput = {
  readonly role: RosterMembershipRoleDto;
  readonly redeemPolicy: "single" | "multi";
  readonly inviteeIdentifier: string | null;
  readonly message: string | null;
};

export function InvitationDialog({
  busy,
  dense,
  disabled,
  allowedRoles = ROSTER_ROLES,
  invitationUrl,
  onCreateInvitation,
  triggerLabel,
  variant = "outline",
}: Readonly<{
  busy?: boolean;
  dense?: boolean;
  disabled?: boolean;
  /** Roles the actor may hand out; anything above player needs role-management rights. */
  allowedRoles?: readonly RosterMembershipRoleDto[];
  invitationUrl?: string | null;
  onCreateInvitation: (input: CreateInvitationInput) => Promise<void>;
  triggerLabel?: string;
  variant?: ButtonProps["variant"];
}>) {
  const { t } = useI18n();
  const roleLabel = useRoleLabels();
  const [role, setRole] = useState<RosterMembershipRoleDto>("player");
  const [policy, setPolicy] = useState<"single" | "multi">("single");
  const [inviteeIdentifier, setInviteeIdentifier] = useState("");
  const [message, setMessage] = useState("");
  const roleItems = allowedRoles.map((value) => ({ value, label: roleLabel[value] }));
  const policyItems = [
    { value: "single", label: t("roster.invite.uses.single") },
    { value: "multi", label: t("roster.invite.uses.multi") },
  ];
  const onlyPlayers = allowedRoles.length === 1;
  // Links for captain or vice-captain roles are always single use; the API enforces it too.
  const rolePolicy = role === "player" ? policy : "single";
  return (
    <Dialog>
      <DialogTrigger disabled={disabled} render={<Button dense={dense} variant={variant} />}>
        <PlusIcon aria-hidden="true" data-icon="inline-start" />{" "}
        {triggerLabel ?? t("roster.invite.trigger")}
      </DialogTrigger>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("roster.invite.title")}</DialogTitle>
          <DialogDescription>{t("roster.invite.description")}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div {...applyStyles(styles.fields)}>
            <Field name="invitation-role">
              <FieldLabel>{t("roster.invite.role")}</FieldLabel>
              <Select
                disabled={onlyPlayers}
                items={roleItems}
                onValueChange={(value) => {
                  if (!value) return;
                  setRole(rosterMembershipRoleSchema.parse(value));
                }}
                value={role}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roleItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {onlyPlayers ? (
                <FieldDescription>{t("roster.invite.rolesRestricted")}</FieldDescription>
              ) : null}
            </Field>
            {role === "player" ? (
              <Field name="invitation-policy">
                <FieldLabel>{t("roster.invite.uses")}</FieldLabel>
                <Select
                  items={policyItems}
                  onValueChange={(value) => {
                    if (value === "single" || value === "multi") setPolicy(value);
                  }}
                  value={policy}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {policyItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            <Field name="invitation-invitee">
              <FieldLabel>{t("roster.invite.invitee")}</FieldLabel>
              <Input
                autoComplete="off"
                onChange={(event) => setInviteeIdentifier(event.target.value)}
                placeholder={t("roster.invite.inviteePlaceholder")}
                value={inviteeIdentifier}
              />
              <FieldDescription>{t("roster.invite.inviteeHint")}</FieldDescription>
            </Field>
            <Field name="invitation-message">
              <FieldLabel>{t("roster.invite.message")}</FieldLabel>
              <Textarea
                onChange={(event) => setMessage(event.target.value)}
                placeholder={t("roster.invite.messagePlaceholder")}
                rows={3}
                value={message}
              />
            </Field>
            {invitationUrl ? <InvitationLinkPanel url={invitationUrl} /> : null}
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose render={<Button dense variant="ghost" />}>{t("common.cancel")}</DialogClose>
          <Button
            dense
            disabled={busy}
            onClick={() =>
              runAction(() =>
                onCreateInvitation({
                  role,
                  redeemPolicy: rolePolicy,
                  inviteeIdentifier: inviteeIdentifier.trim() || null,
                  message: message.trim() || null,
                }),
              )
            }
          >
            {t("roster.invite.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { ExternalClubDialog } from "./external-club-dialog.tsx";
export function RosterRoleEditor({
  busy,
  compact,
  icon,
  transferWarning,
  displayName,
  membershipId,
  onChangeRole,
  role,
}: Readonly<{
  busy?: boolean;
  compact?: boolean;
  icon?: ReactNode;
  transferWarning?: string;
  displayName: string;
  membershipId: string;
  onChangeRole: (membershipId: string, role: RosterMembershipRoleDto) => Promise<void>;
  role: RosterMembershipRoleDto;
}>) {
  const { t } = useI18n();
  const roleLabel = useRoleLabels();
  const roleItems = ROSTER_ROLES.map((value) => ({ value, label: roleLabel[value] }));
  const [pendingRole, setPendingRole] = useState<RosterMembershipRoleDto | null>(null);
  const transfer = pendingRole === "captain" ? transferWarning : undefined;
  return (
    <>
      <Select
        disabled={busy}
        items={roleItems}
        onValueChange={(value) => {
          if (!value) return;
          setPendingRole(rosterMembershipRoleSchema.parse(value));
        }}
        value={role}
      >
        <SelectTrigger
          aria-label={t("roster.role.aria", { name: displayName })}
          className={compact ? styles.compactRoleTrigger : styles.roleTrigger}
        >
          {icon}
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {roleItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setPendingRole(null);
        }}
        open={pendingRole !== null}
      >
        <AlertDialogContent>
          <AlertDialogHeader icon={<UserSwitchIcon size={21} />} tone="warning">
            <AlertDialogTitle>{t("roster.role.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingRole
                ? t("roster.role.confirmDescription", {
                    name: displayName,
                    role: roleLabel[pendingRole].toLowerCase(),
                  })
                : ""}{" "}
              {transfer}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel render={<Button dense variant="ghost" />}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              render={<Button dense />}
              onClick={() => {
                if (!pendingRole) return;
                const nextRole = pendingRole;
                setPendingRole(null);
                runAction(() => onChangeRole(membershipId, nextRole));
              }}
            >
              {t(transfer ? "roster.role.transfer" : "roster.role.confirmAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export { ConfirmAction } from "./competition-team-confirm-action.tsx";
