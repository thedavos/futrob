import { useState } from "react";
import { orgMembershipRoleSchema, type OrgMembershipRoleDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  useToast,
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Field,
  FieldDescription,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@futrob/ui";
import { FutrobApiError } from "@futrob/sdk";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { MessageKey, ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useChangeMemberRoleMutation } from "./organization-queries.ts";
import { styles as memberStyles } from "./organization-members-sections.styles.ts";

const ROLES = ["organizer", "staff", "member"] as const satisfies readonly OrgMembershipRoleDto[];

const ROLE_HINT = {
  organizer: "organizations.members.organizerHint",
  staff: "organizations.members.staffHint",
  member: "organizations.members.memberHint",
} as const satisfies Record<OrgMembershipRoleDto, MessageKey>;

const styles = stylex.create({
  form: { display: "flex", flexDirection: "column", gap: "0.75rem", minWidth: 0 },
  actions: { display: "flex", justifyContent: "flex-end" },
});

export function OrganizationMemberRoleEditor({
  organizationId,
  actorId,
  role,
}: {
  readonly organizationId: string;
  readonly actorId: string;
  readonly role: OrgMembershipRoleDto;
}) {
  const { t } = useI18n();
  const toast = useToast();
  // A draft only applies to the role it was picked against, so a confirmed or refreshed role wins.
  const [draft, setDraft] = useState<{
    readonly role: OrgMembershipRoleDto;
    readonly basis: OrgMembershipRoleDto;
  } | null>(null);
  const selected = draft?.basis === role ? draft.role : role;
  const change = useChangeMemberRoleMutation(organizationId, actorId);
  const medium = applyStyles(memberStyles.mediumText);
  const items = ROLES.map((value) => ({ value, label: t(`shell.workspace.role.${value}`) }));
  return (
    <form
      {...applyStyles(styles.form)}
      onSubmit={(event) => {
        event.preventDefault();
        change.mutate(
          { role: selected },
          {
            onSuccess: () => {
              toast.show({
                id: "member-role",
                variant: "success",
                title: t("organizations.members.roleEditor.saved"),
              });
            },
          },
        );
      }}
    >
      <Field name="organization-member-role">
        <FieldLabel>{t("organizations.members.roleEditor.label")}</FieldLabel>
        <Select
          disabled={change.isPending}
          items={items}
          onValueChange={(value) => {
            const parsed = orgMembershipRoleSchema.safeParse(value);
            if (!parsed.success) return;
            setDraft({ role: parsed.data, basis: role });
            change.reset();
          }}
          value={selected}
        >
          <SelectTrigger dense>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className={medium.className} style={medium.style}>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>{t(ROLE_HINT[selected])}</FieldDescription>
      </Field>
      {change.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{t(roleChangeFailure(change.error))}</AlertDescription>
        </Alert>
      ) : null}
      <div {...applyStyles(styles.actions)}>
        <Button
          dense
          disabled={change.isPending || change.isSuccess || selected === role}
          type="submit"
        >
          {t(
            change.isPending
              ? "organizations.members.roleEditor.saving"
              : "organizations.members.roleEditor.save",
          )}
        </Button>
      </div>
    </form>
  );
}

function roleChangeFailure(error: Error): ParameterlessMessageKey {
  if (!(error instanceof FutrobApiError)) return "organizations.members.roleEditor.failed";
  if (error.code === "authorization.last_organizer")
    return "organizations.members.roleEditor.lastOrganizer";
  if (error.status === 402) return "billing.upsell.organizations.staff_limit_reached";
  if (error.status === 403) return "organizations.members.roleEditor.forbidden";
  return "organizations.members.roleEditor.failed";
}
