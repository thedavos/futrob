import { useId, useState } from "react";
import { rosterMembershipRoleSchema, type RosterMembershipRoleDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  ChoiceGroup,
  ChoiceGroupItem,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Heading,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  typography,
} from "@futrob/ui";
import { ClockIcon, LinkIcon, PaperPlaneTiltIcon, PlusIcon, UserIcon } from "@phosphor-icons/react";
import envelope from "@/assets/illustration-invitations.webp";
import registration from "@/assets/illustration-registration.webp";
import squad from "@/assets/illustration-squad.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { runAction } from "@/shared/presentation/run-action.ts";
import {
  SupportErrorAlert,
  type SupportError,
} from "@/shared/presentation/support-error-alert.tsx";
import type { CreateInvitationInput } from "../competition-team-actions.tsx";
import { ROSTER_ROLES, useRoleLabels } from "../roster-role-labels.ts";
import { styles } from "./captain-invitations.styles.ts";

const options = [
  { mode: "direct", art: registration },
  { mode: "single", art: envelope },
  { mode: "group", art: squad },
] as const;
type Mode = (typeof options)[number]["mode"];

export function InvitationForm({
  busy,
  canManageRoles,
  error,
  onCreate,
  onReset,
}: {
  readonly busy?: boolean;
  readonly canManageRoles: boolean;
  readonly error?: SupportError | null;
  readonly onCreate: (input: CreateInvitationInput) => Promise<void>;
  readonly onReset: () => void;
}) {
  const { t } = useI18n();
  const labels = useRoleLabels();
  const title = useId();
  const [mode, setMode] = useState<Mode>("single");
  const [identifier, setIdentifier] = useState("");
  const [role, setRole] = useState<RosterMembershipRoleDto>("player");
  // Keep a private message for one player out of a shared link when switching modes.
  const [messages, setMessages] = useState<Partial<Record<Mode, string>>>({});
  const message = messages[mode];
  const directed = mode === "direct";
  const group = mode === "group";
  const fixedRole = group || !canManageRoles;
  const disabled = busy || (directed && !identifier.trim());
  const items = ROSTER_ROLES.map((value) => ({ value, label: labels[value] }));
  function clearError() {
    if (error) onReset();
  }
  return (
    <form
      aria-labelledby={title}
      {...applyStyles(styles.form)}
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        runAction(() =>
          onCreate({
            role: fixedRole ? "player" : role,
            inviteeIdentifier: directed ? identifier.trim() : null,
            redeemPolicy: group ? "multi" : "single",
            message: message?.trim() || null,
          }),
        );
      }}
    >
      <div {...applyStyles(styles.options)}>
        <Heading as="h2" className={styles.title} id={title}>
          {t("captain.invitations.choose")}
        </Heading>
        <ChoiceGroup<Mode>
          className={styles.choices}
          aria-labelledby={title}
          value={mode}
          disabled={busy}
          onValueChange={(value) => {
            if (!value) return;
            setMode(value);
            setRole("player");
            clearError();
          }}
        >
          {options.map(({ mode: value, art }) => (
            <ChoiceGroupItem key={value} value={value} className={styles.option}>
              <img data-outline="none" src={art} alt="" {...applyStyles(styles.art)} />
              <span {...applyStyles(styles.copy)}>
                <strong {...applyStyles(styles.optionTitle)}>
                  {t(`captain.invitations.${value}.title`)}
                </strong>
                <Caption as="span" className={styles.description}>
                  {t(`captain.invitations.${value}.hint`)}
                </Caption>
              </span>
              <span
                aria-hidden="true"
                {...applyStyles(styles.radio, mode === value && styles.checked)}
              />
            </ChoiceGroupItem>
          ))}
        </ChoiceGroup>
      </div>
      <div {...applyStyles(styles.fields)}>
        {directed && (
          <Field name="invitation-invitee">
            <FieldLabel>{t("captain.invitations.id")}</FieldLabel>
            <Input
              autoComplete="off"
              required
              maxLength={80}
              disabled={busy}
              value={identifier}
              placeholder={t("roster.invite.inviteePlaceholder")}
              onChange={(event) => {
                setIdentifier(event.target.value);
                clearError();
              }}
            />
            <FieldDescription>{t("captain.invitations.inbox")}</FieldDescription>
          </Field>
        )}
        <div {...applyStyles(styles.settings, fixedRole && styles.fixed)}>
          {fixedRole ? (
            <div {...applyStyles(styles.copy)}>
              <span {...applyStyles(typography.label, styles.line)}>
                <UserIcon size={18} aria-hidden="true" />
                {t("captain.invitations.player")}
              </span>
              {!canManageRoles && !group && <Caption>{t("roster.invite.rolesRestricted")}</Caption>}
            </div>
          ) : (
            <Field name="invitation-role" className={styles.role}>
              <FieldLabel>{t("roster.invite.role")}</FieldLabel>
              <Select
                disabled={busy}
                items={items}
                value={role}
                onValueChange={(value) => {
                  if (value) setRole(rosterMembershipRoleSchema.parse(value));
                  clearError();
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Caption as="span" className={styles.line}>
            <ClockIcon aria-hidden="true" size={16} />
            {t(group ? "captain.invitations.multiTerm" : "captain.invitations.singleTerm")}
          </Caption>
        </div>
      </div>
      {message !== undefined && (
        <label {...applyStyles(styles.copy, typography.label)}>
          {t("roster.invite.message")}
          <Textarea
            disabled={busy}
            maxLength={500}
            rows={2}
            value={message}
            placeholder={t("roster.invite.messagePlaceholder")}
            onChange={(event) => {
              setMessages({ ...messages, [mode]: event.target.value });
              clearError();
            }}
          />
        </label>
      )}
      {error && <SupportErrorAlert error={error} />}
      <div {...applyStyles(styles.actions)}>
        {message === undefined && (
          <Button
            type="button"
            disabled={busy}
            variant="link"
            className={styles.addMessage}
            onClick={() => setMessages({ ...messages, [mode]: "" })}
          >
            <PlusIcon aria-hidden="true" />
            {t("captain.invitations.addMessage")}
          </Button>
        )}
        <Button type="submit" disabled={disabled} className={styles.submit}>
          {directed ? <PaperPlaneTiltIcon aria-hidden="true" /> : <LinkIcon aria-hidden="true" />}
          {t(
            busy
              ? "captain.invitations.creating"
              : directed
                ? "captain.invitations.send"
                : "captain.invitations.create",
          )}
        </Button>
      </div>
    </form>
  );
}
