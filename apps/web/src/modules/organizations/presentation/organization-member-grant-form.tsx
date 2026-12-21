import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  useToast,
  applyStyles,
  Button,
  Field,
  FieldDescription,
  FieldLabel,
  Heading,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { GrantFailureAlert } from "./member-grant-failure-alert.tsx";
import { grantRequest } from "./member-grants-model.ts";
import { useGrantMemberPermissionMutation } from "./organization-queries.ts";

import {
  DELEGABLE_PERMISSION_GROUPS,
  permissionCopy,
  type DelegablePermission,
} from "./permission-catalog.ts";

const ORGANIZATION_SCOPE = "organization";

const styles = stylex.create({
  form: { display: "flex", flexDirection: "column", gap: "0.75rem", minWidth: 0 },
  actions: { display: "flex", justifyContent: "flex-end" },
});

type OrganizationCompetition = { readonly id: string; readonly name: string };

export type CompetitionChoices =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "data"; readonly items: readonly OrganizationCompetition[] };

export function GrantPermissionForm({
  organizationId,
  actorId,
  competitions,
  onChange,
}: {
  readonly organizationId: string;
  readonly actorId: string;
  readonly competitions: CompetitionChoices;
  readonly onChange: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const grant = useGrantMemberPermissionMutation(organizationId, actorId);
  const [scopeDraft, setScopeDraft] = useState<string | null>(null);
  const [permission, setPermission] = useState<DelegablePermission | null>(null);
  const items = competitions.kind === "data" ? competitions.items : [];
  // Least privilege: a competition is offered first and the whole organization last.
  const scopeItems = [
    ...items.map((competition) => ({
      value: competition.id,
      label: competition.name.trim() || t("organizations.members.grants.scope.unnamedCompetition"),
    })),
    { value: ORGANIZATION_SCOPE, label: t("organizations.members.grants.form.wholeOrganization") },
  ];
  const scope = scopeItems.some((item) => item.value === scopeDraft)
    ? (scopeDraft ?? ORGANIZATION_SCOPE)
    : (scopeItems[0]?.value ?? ORGANIZATION_SCOPE);
  const permissionItems = DELEGABLE_PERMISSION_GROUPS.flatMap((group) =>
    group.permissions.map((value) => ({
      value,
      label: t(permissionCopy(value).label),
      group: t(group.label),
    })),
  );
  const busy = grant.isPending || competitions.kind === "loading";
  const submit = () => {
    if (permission === null) return;
    grant.mutate(
      grantRequest({
        organizationId,
        actorId,
        permission,
        scope:
          scope === ORGANIZATION_SCOPE
            ? { kind: "organization" }
            : { kind: "competition", competitionId: scope },
      }),
      {
        onSuccess: () => {
          toast.show({
            id: "member-grant",
            variant: "success",
            title: t("organizations.members.grants.form.done"),
          });
        },
      },
    );
  };

  return (
    <form
      {...applyStyles(styles.form)}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Heading as="h4">{t("organizations.members.grants.form.title")}</Heading>
      {competitions.kind === "error" ? (
        <RetryAlert
          message={t("organizations.members.grants.form.competitionsFailed")}
          retry={competitions.retry}
          t={t}
          variant="warning"
        />
      ) : null}
      <Field name="organization-member-grant-scope">
        <FieldLabel>{t("organizations.members.grants.form.scope")}</FieldLabel>
        <OptionSelect
          disabled={busy}
          items={scopeItems}
          onValueChange={(value) => {
            if (value === null) return;
            setScopeDraft(value);
            grant.reset();
            onChange();
          }}
          value={scope}
          dense
        />
        <FieldDescription>{t("organizations.members.grants.form.scopeHint")}</FieldDescription>
      </Field>
      <Field name="organization-member-grant-permission">
        <FieldLabel>{t("organizations.members.grants.form.permission")}</FieldLabel>
        <OptionSelect
          dense
          disabled={grant.isPending}
          items={permissionItems}
          onValueChange={(value) => {
            const next = permissionItems.find((item) => item.value === value);
            if (!next) return;
            setPermission(next.value);
            grant.reset();
            onChange();
          }}
          value={permission}
          placeholder={t("organizations.members.grants.form.permissionPlaceholder")}
        />
        {permission === null ? null : (
          <FieldDescription>{t(permissionCopy(permission).description)}</FieldDescription>
        )}
      </Field>
      {grant.isError ? (
        <GrantFailureAlert error={grant.error} organizationId={organizationId} retry={submit} />
      ) : null}
      <div {...applyStyles(styles.actions)}>
        <Button dense disabled={busy || permission === null || grant.isSuccess} type="submit">
          {t(
            grant.isPending
              ? "organizations.members.grants.form.pending"
              : "organizations.members.grants.form.submit",
          )}
        </Button>
      </div>
    </form>
  );
}
