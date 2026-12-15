import { type ReactNode, useRef, useState } from "react";
import { Link, useHydrated, useRouterState } from "@tanstack/react-router";
import { CaretRightIcon } from "@phosphor-icons/react";
import type {
  GetPublicOrganizationResponse,
  PublicOrganizationCompetitionDto,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Eyebrow,
  Heading,
  Logo,
  PageHeaderTitle,
  Skeleton,
  TextLink,
  typography,
} from "@futrob/ui";
import venueUrl from "@/assets/illustration-sports-venue.webp";
import backgroundMatchUrl from "@/assets/background-match.webp";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CompetitionCard } from "./public-portal-competition-card.tsx";
import { portalOrganizationPath } from "./public-portal-model.ts";
import {
  PortalDirectoryFilters,
  PortalDirectorySummary,
  PortalDirectoryToolbar,
  portalSearchName,
} from "./public-portal-directory-filters.tsx";
import { SharePortalButton } from "./public-portal-share.tsx";
import { PORTAL_STATUS_LABELS } from "./public-portal-layout.tsx";
import { layoutStyles } from "./public-portal-layout.styles.ts";
import { PortalBusy } from "./public-portal-skeleton.tsx";
import { PortalEmptyLayout } from "./public-portal-empty-section.tsx";
import { organizationStyles as styles } from "./public-portal-organization.styles.ts";

type Organization = GetPublicOrganizationResponse["organization"];

/** The portal's chrome without a competition: brand bar, page body and footer. */
export function PortalStandaloneFrame({
  children,
  organization,
  origin,
}: {
  readonly children: ReactNode;
  readonly organization?: Organization;
  readonly origin?: string;
}) {
  const { t } = useI18n();
  return (
    <div data-slot="public-portal" {...applyStyles(layoutStyles.page)}>
      <header {...applyStyles(layoutStyles.headerBand)}>
        <div {...applyStyles(layoutStyles.topBarBorder)}>
          <div {...applyStyles(layoutStyles.container, layoutStyles.topBar)}>
            <Link aria-label="Futrob" to="/" {...applyStyles(layoutStyles.brand)}>
              <Logo {...applyStyles(layoutStyles.brandLogo)} />
            </Link>
            {organization ? (
              <SharePortalButton
                key={organization.slug}
                origin={origin}
                path={portalOrganizationPath(organization.slug)}
                title={organization.name}
              />
            ) : null}
          </div>
        </div>
        {organization ? (
          <div {...applyStyles(layoutStyles.heroSection, styles.identity)}>
            {/* The hero cover is this page's largest paint: the only image fetched first. */}
            <img
              alt=""
              data-outline="none"
              fetchPriority="high"
              height={558}
              src={backgroundMatchUrl}
              width={1024}
              {...applyStyles(layoutStyles.heroBackdrop)}
            />
            <div aria-hidden="true" {...applyStyles(layoutStyles.heroWash)} />
            <div {...applyStyles(layoutStyles.container, layoutStyles.hero)}>
              <div {...applyStyles(layoutStyles.heroMain)}>
                <OrganizationAvatar
                  bare
                  name={organization.name}
                  previewUrl={organization.logoUrl}
                  size="lg"
                />
                <div {...applyStyles(layoutStyles.heroCopy)}>
                  <Eyebrow>{t("portal.organization.eyebrow")}</Eyebrow>
                  <PageHeaderTitle className={layoutStyles.title}>
                    {organization.name}
                  </PageHeaderTitle>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </header>
      <main {...applyStyles(layoutStyles.container, layoutStyles.main)}>{children}</main>
      <footer {...applyStyles(layoutStyles.footer)}>
        <div {...applyStyles(layoutStyles.container, layoutStyles.footerInner)}>
          <Caption>{t("portal.footer.poweredBy")}</Caption>
          <TextLink className={layoutStyles.footerLink} render={<Link to="/" />} text="caption">
            {t("portal.footer.home")}
            <CaretRightIcon aria-hidden="true" size={14} />
          </TextLink>
        </div>
      </footer>
    </div>
  );
}

/**
 * Public page of an organization (#368): its name, logo and the published competitions it lists.
 * Unlisted competitions keep their own links but never appear here.
 */
export function PortalOrganizationView({
  competitions,
  organization,
  origin,
}: {
  readonly competitions: readonly PublicOrganizationCompetitionDto[];
  readonly organization: Organization;
  readonly origin?: string;
}) {
  const { t } = useI18n();
  return (
    <PortalStandaloneFrame organization={organization} origin={origin}>
      {competitions.length ? (
        <CompetitionDirectory
          key={organization.slug}
          organizationSlug={organization.slug}
          competitions={competitions}
        />
      ) : (
        <PortalEmptyLayout
          illustration={venueUrl}
          description={t("portal.organization.empty.description")}
          title={t("portal.organization.empty.title")}
        />
      )}
    </PortalStandaloneFrame>
  );
}

function CompetitionDirectory({
  organizationSlug,
  competitions,
}: {
  readonly organizationSlug: string;
  readonly competitions: readonly PublicOrganizationCompetitionDto[];
}) {
  const { locale, t } = useI18n();
  const search = useRef<HTMLInputElement>(null);
  const hydrated = useHydrated();
  const { entryKey, previous } = useRouterState({
    select: ({ location, resolvedLocation }) => ({
      entryKey: location.state.__TSR_key,
      previous: resolvedLocation?.state.portalCompetitions,
    }),
  });
  // Only Back to the opening entry restores local filters. A new visit starts unfiltered.
  const [{ query, status, competitionKey }, setFilters] = useState<{
    query: string;
    status: string;
    competitionKey?: string;
  }>(() =>
    hydrated &&
    entryKey &&
    previous?.entryKey === entryKey &&
    previous.organizationSlug === organizationSlug
      ? previous
      : { query: "", status: "" },
  );
  const statuses = (["published", "paused", "finished"] as const).filter((value) =>
    competitions.some((competition) => competition.status === value),
  );
  const showFilters = competitions.length > 3;
  const activeStatus =
    showFilters && statuses.length > 1 ? (statuses.find((value) => value === status) ?? "") : "";
  const term = showFilters ? portalSearchName(query, locale) : "";
  const nameMatches = term
    ? competitions.filter(({ name }) => portalSearchName(name, locale).includes(term))
    : competitions;
  const filtered = activeStatus
    ? nameMatches.filter((competition) => competition.status === activeStatus)
    : nameMatches;

  const directory = { organizationSlug, entryKey, query, status: activeStatus };

  function resetFilters(nextQuery: string) {
    setFilters({ query: nextQuery, status: "" });
    search.current?.focus();
  }

  return (
    <section aria-label={t("portal.organization.competitions")} {...applyStyles(styles.section)}>
      <PortalDirectoryToolbar
        onClear={filtered.length > 0 && (activeStatus || term) ? () => resetFilters("") : undefined}
        clearLabel={
          filtered.length < competitions.length ? (
            <>
              {t("portal.organization.showAll", { count: competitions.length })}
              <CaretRightIcon aria-hidden="true" size={16} />
            </>
          ) : undefined
        }
        heading={
          <Heading as="h2" aria-live="polite">
            {t("portal.organization.competitionCount", { count: filtered.length })}
          </Heading>
        }
      >
        {showFilters ? (
          <PortalDirectoryFilters
            search={search}
            searchLabel={t("portal.organization.search")}
            query={query}
            onQueryChange={(query) => setFilters({ query, status: activeStatus })}
            filterLabel={t("org.competitions.filter.status")}
            items={[
              { value: "", label: t("portal.calendar.filter.allStatuses") },
              ...statuses.map((value) => ({ value, label: t(PORTAL_STATUS_LABELS[value]) })),
            ]}
            value={activeStatus}
            onValueChange={(status) => setFilters({ query, status })}
          />
        ) : null}
      </PortalDirectoryToolbar>
      {showFilters && filtered.length > 0 ? (
        <PortalDirectorySummary
          search={search}
          query={query}
          filter={activeStatus && t(PORTAL_STATUS_LABELS[activeStatus])}
          fallback={t("portal.organization.allCompetitions")}
        />
      ) : null}
      {filtered.length ? (
        <ul aria-label={t("portal.organization.competitions")} {...applyStyles(styles.grid)}>
          {filtered.map((competition) => (
            <li key={competition.competitionKey}>
              <CompetitionCard
                competition={competition}
                directory={directory}
                isTarget={competition.competitionKey === competitionKey}
              />
            </li>
          ))}
        </ul>
      ) : nameMatches.length > 0 ? (
        <div {...applyStyles(styles.statusRecovery)}>
          <EmptyStateCopy className={styles.recoveryCopy}>
            <EmptyStateTitle>{t("portal.organization.filteredEmpty")}</EmptyStateTitle>
            <EmptyStateDescription role="status">
              {t("portal.organization.otherStatuses", { count: nameMatches.length })}
            </EmptyStateDescription>
          </EmptyStateCopy>
          <Button
            className={styles.removeStatus}
            type="button"
            variant="link"
            onClick={() => resetFilters(query)}
          >
            {t("portal.organization.removeStatus")}
            <CaretRightIcon aria-hidden="true" size={16} />
          </Button>
        </div>
      ) : (
        <EmptyState>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("portal.organization.filteredEmpty")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t("portal.directory.filteredEmpty.description")}
            </EmptyStateDescription>
          </EmptyStateCopy>
          <EmptyStateActions>
            <Button type="button" variant="outline" onClick={() => resetFilters("")}>
              {t("portal.calendar.filter.clear")}
            </Button>
          </EmptyStateActions>
        </EmptyState>
      )}
    </section>
  );
}

export function PortalOrganizationLoading() {
  const { t } = useI18n();
  return (
    <PortalStandaloneFrame>
      <PortalBusy label={t("portal.organization.loading")}>
        <div {...applyStyles(styles.loadingRow)}>
          <Skeleton {...applyStyles(styles.logoBone)} />
          <Skeleton {...applyStyles(styles.nameBone)} />
        </div>
        <ul {...applyStyles(styles.grid)}>
          {[0, 1, 2].map((index) => (
            <li key={index}>
              <Skeleton {...applyStyles(styles.cardBone)} />
            </li>
          ))}
        </ul>
      </PortalBusy>
    </PortalStandaloneFrame>
  );
}

/** A read failed (not a 404): retrying reruns the loader. */
export function PortalOrganizationError({ onRetry }: { readonly onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <PortalStandaloneFrame>
      <EmptyState fill>
        <EmptyStateCopy>
          <PageHeaderTitle className={typography.title}>
            {t("portal.organization.error.title")}
          </PageHeaderTitle>
          <EmptyStateDescription>{t("portal.error.description")}</EmptyStateDescription>
        </EmptyStateCopy>
        <EmptyStateActions>
          <Button onClick={onRetry} variant="outline">
            {t("portal.error.retry")}
          </Button>
        </EmptyStateActions>
      </EmptyState>
    </PortalStandaloneFrame>
  );
}

/** Unknown and reserved slugs read the same, so the page never confirms an organization exists. */
export function PortalOrganizationNotFound() {
  const { t } = useI18n();
  return (
    <PortalStandaloneFrame>
      <EmptyState fill>
        <EmptyStateIcon>
          <img alt="" data-outline="none" decoding="async" loading="lazy" src={venueUrl} />
        </EmptyStateIcon>
        <EmptyStateCopy>
          <PageHeaderTitle className={typography.title}>
            {t("portal.organization.notFound.title")}
          </PageHeaderTitle>
          <EmptyStateDescription>
            {t("portal.organization.notFound.description")}
          </EmptyStateDescription>
        </EmptyStateCopy>
        <EmptyStateActions>
          <Button render={<Link to="/" />} role="link" variant="outline">
            {t("portal.notFound.action")}
          </Button>
        </EmptyStateActions>
      </EmptyState>
    </PortalStandaloneFrame>
  );
}
