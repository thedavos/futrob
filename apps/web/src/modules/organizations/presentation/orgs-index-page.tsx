"use client";

import { PlusIcon, TicketIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { Link, Navigate } from "@tanstack/react-router";
import { FutrobApiError } from "@futrob/sdk";
import {
  applyStyles,
  Button,
  Caption,
  LoadingIndicator,
  PageHeader,
  PageHeaderActions,
  PageHeaderTitle,
  TextLink,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { OrganizationPicker } from "./organization-picker.tsx";
import { useMyMembershipsQuery } from "./organization-queries.ts";

const narrow = "@container (max-width: 35rem)";
const styles = stylex.create({
  main: {
    width: "100%",
    minWidth: 0,
    containerType: "inline-size",
  },
  header: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    rowGap: "0.875rem",
    marginBottom: { default: "1.375rem", [narrow]: "1rem" },
  },
  actions: {
    width: { default: "auto", [narrow]: "100%" },
    justifyContent: "space-between",
    alignSelf: "center",
    gap: "0.5rem",
  },
  join: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    minHeight: { default: "var(--control-height-dense)", [narrow]: "var(--control-height-touch)" },
    paddingInline: { default: "0.5rem", [narrow]: 0 },
  },
  actionIcon: { display: { default: "block", "@container (max-width: 19rem)": "none" } },
  create: { paddingInline: { default: "0.75rem", "@container (max-width: 20rem)": "0.5rem" } },
  status: { display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" },
});

export function OrgsIndexPage() {
  const { t } = useI18n();
  const query = useMyMembershipsQuery();
  const memberships = query.data?.memberships;
  const denied =
    query.error instanceof FutrobApiError &&
    (query.error.status === 401 || query.error.status === 403);

  if (!denied && memberships?.length === 0) {
    return <Navigate to="/onboarding" />;
  }
  if (!denied && memberships?.length === 1) {
    return <Navigate params={{ orgId: memberships[0]!.organizationId }} to="/orgs/$orgId" />;
  }

  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader className={styles.header}>
        <PageHeaderTitle>{t("organizations.picker.title")}</PageHeaderTitle>
        <PageHeaderActions className={styles.actions}>
          <TextLink
            className={styles.join}
            render={<Link to="/invitations/accept" state={{ invitationSource: "organizations" }} />}
          >
            <TicketIcon size={16} aria-hidden="true" {...applyStyles(styles.actionIcon)} />
            {t("organizations.picker.join")}
          </TextLink>
          <Button
            dense
            variant="outline"
            className={styles.create}
            render={<Link to="/orgs/new" />}
          >
            <PlusIcon aria-hidden="true" {...applyStyles(styles.actionIcon)} />
            {t("organizations.create.title")}
          </Button>
        </PageHeaderActions>
      </PageHeader>
      {query.isError && (
        <div role="alert" {...applyStyles(styles.status)}>
          <Caption>
            {t(denied ? "organizations.picker.denied" : "organizations.picker.error")}
          </Caption>
          {!denied && (
            <Button
              dense
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {t("common.retry")}
            </Button>
          )}
        </div>
      )}
      {query.isPending && <LoadingIndicator label={t("organizations.picker.loading")} />}
      {!denied && memberships && <OrganizationPicker memberships={memberships} />}
    </main>
  );
}
