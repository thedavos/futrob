import { PlusIcon, ShieldSlashIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";
import type { MemberAccessGrantDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  useToast,
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  applyStyles,
  Badge,
  Button,
  Caption,
  Heading,
  SectionTitle,
} from "@futrob/ui";
import { useOrganizationCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { GrantFailureAlert } from "./member-grant-failure-alert.tsx";
import { groupMemberGrants, type MemberGrantGroup } from "./member-grants-model.ts";
import { GrantPermissionForm } from "./organization-member-grant-form.tsx";
import { useMemberGrantsQuery, useRevokeMemberGrantMutation } from "./organization-queries.ts";
import { styles as memberStyles } from "./organization-members-sections.styles.ts";
import { permissionCopy } from "./permission-catalog.ts";

const styles = stylex.create({
  section: { display: "flex", flexDirection: "column", gap: "1rem", minWidth: 0 },
  group: { display: "flex", flexDirection: "column", gap: "0.5rem", minWidth: 0 },
  row: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    flexWrap: "wrap",
    rowGap: "0.5rem",
    columnGap: "0.75rem",
    minWidth: 0,
  },
  rowCopy: {
    display: "flex",
    flexDirection: "column",
    gap: "0.125rem",
    minWidth: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "12rem",
  },
  rowHead: { display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" },
});

/**
 * Permissions delegated to one member, grouped by where they apply, with grant and revoke.
 * Rendered only for viewers with `authorization.grants.manage`; the API re-checks each call.
 */
export function OrganizationMemberGrants({
  organizationId,
  actorId,
}: {
  readonly organizationId: string;
  readonly actorId: string;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const grants = useMemberGrantsQuery(organizationId, actorId, true);
  const competitionsQuery = useOrganizationCompetitionsQuery(organizationId);
  const competitions = competitionsQuery.data?.competitions ?? [];
  const revoke = useRevokeMemberGrantMutation(organizationId, actorId);
  const titleId = useId();
  function onRevoked() {
    toast.show({
      id: "member-grant",
      variant: "success",
      title: t("organizations.members.grants.revoke.done"),
    });
  }
  const [granting, setGranting] = useState(false);
  return (
    <section {...applyStyles(styles.section)} aria-labelledby={titleId}>
      <SectionTitle as="h3" id={titleId}>
        {t("organizations.members.grants.title")}
      </SectionTitle>
      {revoke.isError ? (
        <GrantFailureAlert
          error={revoke.error}
          organizationId={organizationId}
          retry={() => revoke.mutate(revoke.variables, { onSuccess: onRevoked })}
        />
      ) : null}
      {grants.isPending ? (
        <Caption>{t("organizations.members.grants.loading")}</Caption>
      ) : grants.isError ? (
        <RetryAlert
          message={t("organizations.members.grants.failed")}
          retry={() => void grants.refetch()}
          t={t}
        />
      ) : grants.data.grants.length === 0 ? (
        <div {...applyStyles(memberStyles.copy)}>
          <span {...applyStyles(memberStyles.name)}>{t("organizations.members.grants.empty")}</span>
          <Caption {...applyStyles(memberStyles.secondary)}>
            {t("organizations.members.grants.emptyHint")}
          </Caption>
        </div>
      ) : (
        groupMemberGrants(grants.data.grants, competitions).map((group) => (
          <GrantGroup
            group={group}
            key={group.kind === "competition" ? group.competitionId : group.kind}
            onRevoke={async (grant) => {
              revoke.reset();
              await revoke.mutateAsync(grant, { onSuccess: onRevoked }).catch(() => undefined);
            }}
          />
        ))
      )}
      <div>
        <Button
          dense
          type="button"
          variant={granting ? "ghost" : "outline"}
          aria-expanded={granting}
          onClick={() => setGranting(!granting)}
        >
          {granting ? (
            t("common.cancel")
          ) : (
            <>
              <PlusIcon aria-hidden />
              {t("organizations.members.grants.form.title")}
            </>
          )}
        </Button>
      </div>
      {granting ? (
        <GrantPermissionForm
          actorId={actorId}
          competitions={
            competitionsQuery.isPending
              ? { kind: "loading" }
              : competitionsQuery.isError
                ? { kind: "error", retry: () => void competitionsQuery.refetch() }
                : { kind: "data", items: competitions }
          }
          onChange={() => revoke.reset()}
          organizationId={organizationId}
        />
      ) : null}
    </section>
  );
}

function groupLabel(group: MemberGrantGroup, t: Translator): string {
  switch (group.kind) {
    case "organization":
      return t("organizations.members.grants.scope.organization");
    case "competition":
      return group.name ?? t("organizations.members.grants.scope.unnamedCompetition");
    case "other":
      return t("organizations.members.grants.scope.other");
  }
}

function GrantGroup({
  group,
  onRevoke,
}: {
  readonly group: MemberGrantGroup;
  readonly onRevoke: (grant: MemberAccessGrantDto) => Promise<void>;
}) {
  const { t } = useI18n();
  const scope = groupLabel(group, t);
  return (
    <div {...applyStyles(styles.group)}>
      <Heading as="h4">{scope}</Heading>
      <ul {...applyStyles(memberStyles.accessList)}>
        {group.grants.map((grant) => {
          const copy = permissionCopy(grant.permission);
          const label = t(copy.label);
          return (
            <li key={grant.id} {...applyStyles(styles.row)}>
              <div {...applyStyles(styles.rowCopy)}>
                <div {...applyStyles(styles.rowHead)}>
                  <span {...applyStyles(memberStyles.name)}>{label}</span>
                  <Badge variant={grant.effect === "allow" ? "neutral" : "destructive"}>
                    {t(
                      grant.effect === "allow"
                        ? "organizations.members.grants.allow"
                        : "organizations.members.grants.deny",
                    )}
                  </Badge>
                </div>
                <Caption {...applyStyles(memberStyles.secondary)}>{t(copy.description)}</Caption>
                {grant.reason ? (
                  <Caption {...applyStyles(memberStyles.secondary)}>{grant.reason}</Caption>
                ) : null}
              </div>
              <RevokeGrantDialog
                onRevoke={() => onRevoke(grant)}
                permission={label}
                scope={scope}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RevokeGrantDialog({
  permission,
  scope,
  onRevoke,
}: {
  readonly permission: string;
  readonly scope: string;
  readonly onRevoke: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <AlertDialog
      onOpenChange={(next) => {
        if (!pending) setOpen(next);
      }}
      open={open}
    >
      <AlertDialogTrigger
        render={
          <Button
            dense
            aria-label={t("organizations.members.grants.revoke.label", { permission, scope })}
            variant="outline"
          />
        }
      >
        {t("organizations.members.grants.revoke.trigger")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader icon={<ShieldSlashIcon size={21} />} tone="danger">
          <AlertDialogTitle>{t("organizations.members.grants.revoke.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("organizations.members.grants.revoke.description", { permission, scope })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending} render={<Button dense variant="ghost" />}>
            {t("common.cancel")}
          </AlertDialogCancel>
          <Button
            dense
            disabled={pending}
            onClick={async () => {
              setPending(true);
              // The outcome, success or failure, is reported next to the list.
              await onRevoke();
              setPending(false);
              setOpen(false);
            }}
            variant="destructive"
          >
            {t(
              pending
                ? "organizations.members.grants.revoke.pending"
                : "organizations.members.grants.revoke.confirm",
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
