"use client";

import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowSquareOutIcon,
  CaretRightIcon,
  ClockCounterClockwiseIcon,
  CreditCardIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { OrganizationProfileDto } from "@futrob/api-contracts";
import { BILLING_PERMISSION } from "@futrob/billing";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Body,
  Button,
  Caption,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  Heading,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import {
  portalOrganizationLink,
  portalOrganizationPath,
} from "@/modules/public-portal/presentation/public-portal-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { OrganizationAvatar } from "./organization-avatar.tsx";
import { useOrganizationProfileQuery } from "./organization-queries.ts";
import {
  OrganizationSettingsForm,
  type OrganizationSettingsDraftSnapshot,
} from "./organization-settings-form.tsx";
import { OrganizationSettingsFormSkeleton } from "./organization-settings-skeleton.tsx";

const styles = stylex.create({
  body: {
    marginTop: "1rem",
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
    containerType: "inline-size",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@container (min-width: 52rem)": "minmax(0, 2fr) minmax(17rem, 1fr)",
    },
    gap: "1.5rem",
    alignItems: "start",
    minWidth: 0,
  },
  mainColumn: {
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
    minWidth: 0,
  },
  sideColumn: {
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
    minWidth: 0,
  },
  card: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  cardHeader: {
    paddingInline: "1.25rem",
    paddingTop: "1.25rem",
    paddingBottom: "0.75rem",
    gap: "0.25rem",
  },
  cardContent: {
    paddingInline: "1.25rem",
    paddingBottom: "1.25rem",
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
    minWidth: 0,
  },
  previewIdentity: {
    display: "flex",
    alignItems: "center",
    gap: "0.875rem",
    minWidth: 0,
  },
  previewCopy: {
    display: "flex",
    flexDirection: "column",
    gap: "0.125rem",
    minWidth: 0,
    flexGrow: 1,
  },
  previewName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: 600,
  },
  previewPath: {
    fontFamily: "var(--font-mono)",
    fontSize: "var(--text-xs)",
    color: colors.mutedForeground,
    overflowWrap: "anywhere",
  },
  portalButton: {
    width: "100%",
  },
  adminList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
  },
  adminItem: {
    borderTopWidth: {
      default: 1,
      ":first-child": 0,
    },
    borderTopStyle: "solid",
    borderTopColor: colors.borderSubtle,
  },
  adminLink: {
    display: "flex",
    minHeight: "var(--control-height-touch)",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    paddingInline: "0.5rem",
    marginInline: "-0.5rem",
    paddingBlock: "0.5rem",
    borderRadius: "var(--corner-md)",
    color: colors.foreground,
    textDecorationLine: "none",
    backgroundColor: {
      default: null,
      ":hover": colors.muted,
    },
    transitionProperty: "background-color",
    transitionDuration: "var(--duration-fast)",
    transitionTimingFunction: "var(--ease-standard)",
    outlineStyle: "none",
    boxShadow: {
      default: null,
      ":focus-visible": "0 0 0 2px color-mix(in oklab, var(--ring) 25%, transparent)",
    },
  },
  adminLinkLabel: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.625rem",
    minWidth: 0,
    fontWeight: 500,
  },
  adminIcon: {
    width: "1.125rem",
    height: "1.125rem",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
  chevron: {
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
});

const SETTINGS_CAPABILITIES = {
  audit: ORGANIZATION_PERMISSION.auditTrailRead,
  members: ORGANIZATION_PERMISSION.membershipsRead,
  plan: BILLING_PERMISSION.read,
  update: ORGANIZATION_PERMISSION.update,
} as const;

export function OrganizationSettingsPage({ organizationId }: { readonly organizationId: string }) {
  const { t } = useI18n();
  const profileQuery = useOrganizationProfileQuery(organizationId);
  const caps = useCapabilities({ organizationId }, SETTINGS_CAPABILITIES);
  const readOnly = !caps.loading && !caps.update;
  const loading = profileQuery.isPending;

  const [savedOverride, setSavedOverride] = useState<OrganizationProfileDto | null>(null);
  const [draft, setDraft] = useState<OrganizationSettingsDraftSnapshot | null>(null);

  const storedProfile =
    savedOverride && savedOverride.organizationId === organizationId
      ? savedOverride
      : (profileQuery.data ?? null);

  const hasAdminLinks = caps.members || caps.plan || caps.audit;

  return (
    <PageScaffold
      loading={loading ? t("organizations.settings.loading") : null}
      page="organization.settings"
      width="default"
    >
      <div {...applyStyles(styles.body)}>
        {readOnly ? (
          <Alert variant="info">
            <AlertDescription>{t("organizations.settings.readOnly")}</AlertDescription>
          </Alert>
        ) : null}

        <div
          aria-busy={loading || undefined}
          data-slot="organization-settings-profile"
          {...applyStyles(styles.grid)}
        >
          <div {...applyStyles(styles.mainColumn)}>
            {profileQuery.isError ? (
              <RetryAlert
                message={t("organizations.settings.loadFailed")}
                retry={() => void profileQuery.refetch()}
                t={t}
              />
            ) : null}

            {loading ? <OrganizationSettingsFormSkeleton showSubmit={!readOnly} /> : null}

            {storedProfile ? (
              <OrganizationSettingsForm
                canEdit={caps.update}
                key={storedProfile.organizationId}
                onDraftChange={setDraft}
                onSaved={(saved) => {
                  setSavedOverride(saved);
                  setDraft(null);
                }}
                profile={storedProfile}
              />
            ) : null}
          </div>

          {!loading && (storedProfile || hasAdminLinks) ? (
            <aside {...applyStyles(styles.sideColumn)}>
              {storedProfile ? <PublicPreviewCard draft={draft} stored={storedProfile} /> : null}
              {hasAdminLinks ? (
                <AdministrationCard
                  canAudit={caps.audit}
                  canMembers={caps.members}
                  canPlan={caps.plan}
                  organizationId={organizationId}
                />
              ) : null}
            </aside>
          ) : null}
        </div>
      </div>
    </PageScaffold>
  );
}

function PublicPreviewCard({
  stored,
  draft,
}: {
  readonly stored: OrganizationProfileDto;
  readonly draft: OrganizationSettingsDraftSnapshot | null;
}) {
  const { t } = useI18n();
  const headingId = useId();
  const previewName = draft?.name.trim() || stored.name;
  const draftSlug = draft?.slug.trim() ?? stored.slug;
  const slugUnsaved = draftSlug.length > 0 && draftSlug !== stored.slug;
  const savedPortalLink = portalOrganizationLink(stored.slug);

  return (
    <Card aria-labelledby={headingId} className={styles.card}>
      <CardHeader className={styles.cardHeader}>
        <Heading className={typography.title} id={headingId}>
          {t("organizations.settings.preview.title")}
        </Heading>
        <CardDescription>{t("organizations.settings.preview.description")}</CardDescription>
      </CardHeader>
      <CardContent className={styles.cardContent}>
        <div {...applyStyles(styles.previewIdentity)}>
          <OrganizationAvatar bare logo={stored.logo} name={previewName} size="lg" />
          <div {...applyStyles(styles.previewCopy)}>
            <Body as="span" className={styles.previewName}>
              {previewName}
            </Body>
            <span {...applyStyles(styles.previewPath)}>
              {portalOrganizationPath(slugUnsaved ? draftSlug : stored.slug)}
            </span>
          </div>
        </div>
        <Button
          className={styles.portalButton}
          nativeButton={false}
          render={<Link {...savedPortalLink} />}
          role="link"
          variant="outline"
        >
          <ArrowSquareOutIcon aria-hidden="true" weight="regular" />
          {t("organizations.settings.preview.openPortal")}
        </Button>
        {slugUnsaved ? (
          <Caption>{t("organizations.settings.preview.savedSlugHint")}</Caption>
        ) : null}
      </CardContent>
    </Card>
  );
}

function AdministrationCard({
  organizationId,
  canMembers,
  canPlan,
  canAudit,
}: {
  readonly organizationId: string;
  readonly canMembers: boolean;
  readonly canPlan: boolean;
  readonly canAudit: boolean;
}) {
  const { t } = useI18n();
  const headingId = useId();

  return (
    <Card aria-labelledby={headingId} className={styles.card}>
      <CardHeader className={styles.cardHeader}>
        <Heading className={typography.title} id={headingId}>
          {t("organizations.settings.admin.title")}
        </Heading>
        <CardDescription>{t("organizations.settings.admin.description")}</CardDescription>
      </CardHeader>
      <CardContent className={styles.cardContent}>
        <ul {...applyStyles(styles.adminList)}>
          {canMembers ? (
            <li {...applyStyles(styles.adminItem)}>
              <Link
                params={{ orgId: organizationId }}
                to="/orgs/$orgId/settings/members"
                {...applyStyles(styles.adminLink)}
              >
                <span {...applyStyles(styles.adminLinkLabel, typography.body)}>
                  <UsersThreeIcon
                    aria-hidden="true"
                    weight="regular"
                    {...applyStyles(styles.adminIcon)}
                  />
                  <span>{t("pages.organization.members.title")}</span>
                </span>
                <CaretRightIcon aria-hidden="true" {...applyStyles(styles.chevron)} />
              </Link>
            </li>
          ) : null}
          {canPlan ? (
            <li {...applyStyles(styles.adminItem)}>
              <Link
                params={{ orgId: organizationId }}
                to="/orgs/$orgId/settings/plan"
                {...applyStyles(styles.adminLink)}
              >
                <span {...applyStyles(styles.adminLinkLabel, typography.body)}>
                  <CreditCardIcon
                    aria-hidden="true"
                    weight="regular"
                    {...applyStyles(styles.adminIcon)}
                  />
                  <span>{t("pages.organization.plan.title")}</span>
                </span>
                <CaretRightIcon aria-hidden="true" {...applyStyles(styles.chevron)} />
              </Link>
            </li>
          ) : null}
          {canAudit ? (
            <li {...applyStyles(styles.adminItem)}>
              <Link
                params={{ orgId: organizationId }}
                to="/orgs/$orgId/settings/audit"
                {...applyStyles(styles.adminLink)}
              >
                <span {...applyStyles(styles.adminLinkLabel, typography.body)}>
                  <ClockCounterClockwiseIcon
                    aria-hidden="true"
                    weight="regular"
                    {...applyStyles(styles.adminIcon)}
                  />
                  <span>{t("audit.title")}</span>
                </span>
                <CaretRightIcon aria-hidden="true" {...applyStyles(styles.chevron)} />
              </Link>
            </li>
          ) : null}
        </ul>
      </CardContent>
    </Card>
  );
}
