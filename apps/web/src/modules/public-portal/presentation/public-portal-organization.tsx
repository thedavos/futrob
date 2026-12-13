import type { ReactNode } from "react";
import { useId } from "react";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon } from "@phosphor-icons/react";
import type {
  GetPublicOrganizationResponse,
  PublicOrganizationCompetitionDto,
} from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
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
} from "@futrob/ui";
import notFoundUrl from "@/assets/illustration-sports-venue.webp";
import { COMPETITION_COVER_ASSETS } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import {
  competitionFormatLabel,
  competitionScheduleLabel,
} from "@/modules/competitions/presentation/competition-labels.ts";
import { OrganizationAvatar } from "@/modules/organizations/presentation/organization-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PORTAL_STATUS_BADGES, PORTAL_STATUS_LABELS } from "./public-portal-layout.tsx";
import { layoutStyles } from "./public-portal-layout.styles.ts";
import { PortalBusy } from "./public-portal-skeleton.tsx";
import { PortalEmpty } from "./public-portal-states.tsx";
import { organizationStyles } from "./public-portal-organization.styles.ts";

type Organization = GetPublicOrganizationResponse["organization"];

/** The portal's chrome without a competition: brand bar, page body and footer. */
export function PortalStandaloneFrame({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div data-slot="public-portal" {...applyStyles(layoutStyles.page)}>
      <header {...applyStyles(layoutStyles.headerBand, layoutStyles.topBarBorder)}>
        <div {...applyStyles(layoutStyles.container, layoutStyles.topBar)}>
          <Link aria-label="Futrob" to="/" {...applyStyles(layoutStyles.brand)}>
            <Logo {...applyStyles(layoutStyles.brandLogo)} />
          </Link>
        </div>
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
}: {
  readonly competitions: readonly PublicOrganizationCompetitionDto[];
  readonly organization: Organization;
}) {
  const { t } = useI18n();
  const headingId = useId();
  return (
    <PortalStandaloneFrame>
      <div {...applyStyles(organizationStyles.hero)}>
        <div {...applyStyles(organizationStyles.logoFrame)}>
          <OrganizationAvatar
            bare
            name={organization.name}
            previewUrl={organization.logoUrl}
            size="lg"
          />
        </div>
        <div {...applyStyles(organizationStyles.heroCopy)}>
          <Eyebrow>{t("portal.organization.eyebrow")}</Eyebrow>
          <PageHeaderTitle className={organizationStyles.name}>{organization.name}</PageHeaderTitle>
          <Caption as="p">
            {t("portal.organization.competitionCount", { count: competitions.length })}
          </Caption>
        </div>
      </div>

      <section aria-labelledby={headingId} {...applyStyles(organizationStyles.section)}>
        <Heading as="h2" id={headingId}>
          {t("portal.organization.competitions")}
        </Heading>
        {competitions.length === 0 ? (
          <PortalEmpty
            description={t("portal.organization.empty.description")}
            title={t("portal.organization.empty.title")}
          />
        ) : (
          <ul aria-labelledby={headingId} {...applyStyles(organizationStyles.grid)}>
            {competitions.map((competition) => (
              <li key={competition.competitionKey}>
                <CompetitionCard competition={competition} organizationSlug={organization.slug} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </PortalStandaloneFrame>
  );
}

function CompetitionCard({
  competition,
  organizationSlug,
}: {
  readonly competition: PublicOrganizationCompetitionDto;
  readonly organizationSlug: string;
}) {
  const { locale, t } = useI18n();
  const cover =
    competition.coverImageUrl ?? COMPETITION_COVER_ASSETS[competition.coverPreset ?? "cup"].src;
  const facts = [
    competitionFormatLabel(competition.format, t),
    competitionScheduleLabel(
      { startsOn: competition.startsOn, endsOn: competition.endsOn },
      locale,
      t,
    ),
  ].filter((fact): fact is string => fact !== null);
  return (
    <Link
      params={{ organizationSlug, competitionKey: competition.competitionKey }}
      to="/$organizationSlug/$competitionKey"
      {...applyStyles(organizationStyles.card)}
    >
      <img
        alt=""
        data-outline="none"
        decoding="async"
        height={56}
        loading="lazy"
        src={cover}
        width={56}
        {...applyStyles(
          organizationStyles.cover,
          competition.coverImageUrl !== null && organizationStyles.coverUpload,
        )}
      />
      <span {...applyStyles(organizationStyles.cardCopy)}>
        <Heading as="h3" className={organizationStyles.cardName}>
          {competition.name}
        </Heading>
        <Badge variant={PORTAL_STATUS_BADGES[competition.status]}>
          {t(PORTAL_STATUS_LABELS[competition.status])}
        </Badge>
        <Caption as="span">{facts.join(" · ")}</Caption>
      </span>
    </Link>
  );
}

export function PortalOrganizationLoading() {
  const { t } = useI18n();
  return (
    <PortalStandaloneFrame>
      <PortalBusy label={t("portal.organization.loading")}>
        <div {...applyStyles(organizationStyles.hero, organizationStyles.loadingRow)}>
          <Skeleton {...applyStyles(organizationStyles.logoBone)} />
          <Skeleton {...applyStyles(organizationStyles.nameBone)} />
        </div>
        <ul {...applyStyles(organizationStyles.grid)}>
          {[0, 1, 2].map((index) => (
            <li key={index}>
              <Skeleton {...applyStyles(organizationStyles.cardBone)} />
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
          <EmptyStateTitle>{t("portal.organization.error.title")}</EmptyStateTitle>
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
          <img alt="" data-outline="none" decoding="async" loading="lazy" src={notFoundUrl} />
        </EmptyStateIcon>
        <EmptyStateCopy>
          <EmptyStateTitle>{t("portal.organization.notFound.title")}</EmptyStateTitle>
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
