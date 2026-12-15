import { useId, useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { PortalNavigation } from "./public-portal-navigation.tsx";
import { Link } from "@tanstack/react-router";
import { CaretDownIcon, CaretRightIcon, TrophyIcon } from "@phosphor-icons/react";
import type { PublicCompetitionDto, PublicCompetitionStatusDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Caption,
  Eyebrow,
  Logo,
  PageHeaderTitle,
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
  Skeleton,
  TextLink,
  typography,
  vis,
} from "@futrob/ui";
import backgroundMatchUrl from "@/assets/background-match.webp";
import { COMPETITION_COVER_ASSETS } from "@/modules/competitions/presentation/competition-cover-assets.ts";
import {
  competitionGameEditionLabel,
  competitionPlatformLabel,
  competitionRegionLabel,
  competitionScheduleLabel,
} from "@/modules/competitions/presentation/competition-labels.ts";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  portalOrganizationLink,
  organizationSlugLabel,
  portalPath,
  type PortalProgress,
  type PortalRef,
  type PortalSection,
} from "./public-portal-model.ts";
import { PendingCoverFacts } from "./public-portal-cover-facts.tsx";
import { SharePortalButton } from "./public-portal-share.tsx";
import { layoutStyles } from "./public-portal-layout.styles.ts";
import { compactHeader } from "./public-portal-compact-header.styles.ts";
import { boneStyles } from "./public-portal-skeleton.styles.ts";

export { portalSectionRoute } from "./public-portal-navigation.tsx";

export const PORTAL_STATUS_LABELS = {
  published: "portal.header.published",
  paused: "portal.status.paused",
  finished: "portal.status.finished",
} as const satisfies Record<PublicCompetitionStatusDto, ParameterlessMessageKey>;

export const PORTAL_STATUS_BADGES = {
  published: "primary",
  paused: "warning",
  finished: "neutral",
} as const satisfies Record<PublicCompetitionStatusDto, "primary" | "warning" | "neutral">;

export function CompetitionArtwork({
  className,
  competition,
  compact = false,
  lazy = false,
}: {
  readonly className?: stylex.StyleXStyles;
  readonly competition: Pick<PublicCompetitionDto, "coverPreset" | "coverImageUrl">;
  readonly compact?: boolean;
  readonly lazy?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const preset = COMPETITION_COVER_ASSETS[competition.coverPreset ?? "cup"].src;
  const uploaded = !!competition.coverImageUrl && competition.coverImageUrl !== failedUrl;
  const src = uploaded ? competition.coverImageUrl : preset;
  const frame = applyStyles(
    layoutStyles.coverFrame,
    compact && compactHeader.artwork,
    className,
    uploaded && layoutStyles.coverUpload,
  );
  if (!src || failedUrl === preset)
    return (
      <div aria-hidden="true" {...frame}>
        <Logo {...applyStyles(layoutStyles.brandLogo)} />
      </div>
    );
  return (
    <div {...frame}>
      <img
        alt=""
        data-outline="none"
        height={72}
        width={72}
        loading={lazy ? "lazy" : "eager"}
        src={src}
        ref={(image) => {
          // SSR images can fail before React attaches the error handler.
          if (image?.complete && image.naturalWidth === 0) setFailedUrl(src);
        }}
        onError={() => setFailedUrl(src)}
        {...applyStyles(layoutStyles.coverImg, uploaded && layoutStyles.coverUploadImg)}
      />
    </div>
  );
}

/** Keep the competition identity visible while prioritizing matchday content. */
export function PublicPortalLayout({
  busyLabel,
  championName = null,
  children,
  competition,
  coverWithoutFixtures = false,
  origin,
  portalRef,
  progress = null,
  section,
  sharePath,
}: {
  readonly busyLabel?: string;
  readonly championName?: string | null;
  readonly children: ReactNode;
  readonly competition?: PublicCompetitionDto;
  readonly coverWithoutFixtures?: boolean;
  readonly origin?: string;
  readonly portalRef?: PortalRef;
  readonly progress?: PortalProgress | null;
  readonly section: PortalSection | null;
  readonly sharePath?: string | null;
}) {
  const { locale, t } = useI18n();
  const pending = competition === undefined;
  const isCover = section === "cover";
  const isBracket = section === "bracket";
  // Team profiles have no section of their own and share the directory's compact header.
  const hasCompactHeader = !isCover && !isBracket;
  const detailsId = useId();
  const path =
    sharePath === undefined && portalRef && section ? portalPath(portalRef, section) : sharePath;
  const orgLabel = portalRef ? organizationSlugLabel(portalRef.organizationSlug) : null;
  const schedule = pending
    ? null
    : competitionScheduleLabel(
        { startsOn: competition.startsOn, endsOn: competition.endsOn },
        locale,
        t,
      );
  const region = pending ? null : competitionRegionLabel(competition.region, t);
  const showPendingFacts = isCover && coverWithoutFixtures && region !== null;
  const facts =
    pending || showPendingFacts
      ? []
      : [
          t(`competitionRules.format.${competition.format}`),
          region,
          t("portal.header.teams", { count: competition.approvedTeamCount }),
          schedule,
        ].filter((part): part is string => part !== null);
  const editionText = pending
    ? null
    : `${competitionGameEditionLabel(competition.gameEdition)} · ${competitionPlatformLabel(competition.platform)}`;
  // The progress primitive associates its label only after hydration.
  const progressLabel = progress
    ? t(progress.completed ? "portal.header.progressCompleted" : "portal.header.progress", {
        official: progress.official,
        total: progress.total,
      })
    : undefined;
  const renderDetails = (placement: "header" | "main") => (
    <div
      id={hasCompactHeader ? detailsId : undefined}
      {...applyStyles(
        layoutStyles.details,
        hasCompactHeader && compactHeader.details,
        isBracket && placement === "header" && layoutStyles.bracketHeaderDetails,
        isBracket && placement === "main" && layoutStyles.bracketMobileDetails,
      )}
    >
      <div {...applyStyles(layoutStyles.facts)}>
        {pending ? (
          <Skeleton {...applyStyles(boneStyles.factsBone)} />
        ) : (
          <Caption as="p">{facts.join(" · ")}</Caption>
        )}
      </div>
      {!pending && progress ? (
        <div {...applyStyles(layoutStyles.progressWrap)}>
          <Progress max={100} value={progress.percent} aria-label={progressLabel}>
            <ProgressLabel>{progressLabel}</ProgressLabel>
            <ProgressValue className={layoutStyles.progressValue}>
              {() => `${progress.percent}%`}
            </ProgressValue>
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      {busyLabel ? (
        <span aria-label={busyLabel} role="status" {...applyStyles(vis.srOnly)}>
          {busyLabel}
        </span>
      ) : null}
      <div
        aria-busy={busyLabel ? true : undefined}
        aria-label={busyLabel}
        role={busyLabel ? "group" : undefined}
        data-slot="public-portal"
        {...applyStyles(layoutStyles.page)}
      >
        <header {...applyStyles(layoutStyles.headerBand)}>
          <div {...applyStyles(layoutStyles.topBarBorder)}>
            <div
              {...applyStyles(layoutStyles.container, layoutStyles.topBar, stylex.defaultMarker())}
            >
              <div {...applyStyles(layoutStyles.brandGroup)}>
                <Link aria-label="Futrob" to="/" {...applyStyles(layoutStyles.brand)}>
                  <Logo {...applyStyles(layoutStyles.brandLogo)} />
                </Link>
                {portalRef && orgLabel ? (
                  <Link
                    aria-label={t("portal.header.organizationLink", { name: orgLabel })}
                    {...portalOrganizationLink(portalRef.organizationSlug)}
                    {...applyStyles(typography.label, layoutStyles.orgLink)}
                  >
                    <span {...applyStyles(layoutStyles.orgName)}>{orgLabel}</span>
                  </Link>
                ) : null}
              </div>
              <div {...applyStyles(layoutStyles.topBarRight)}>
                {pending ? (
                  <Skeleton {...applyStyles(boneStyles.timeZoneBone)} />
                ) : (
                  <>
                    <Caption className={layoutStyles.timeZoneLabel}>
                      {t("portal.header.timeZone", { zone: competition.timeZone })}
                    </Caption>
                    {path ? (
                      <SharePortalButton
                        key={path}
                        origin={origin}
                        path={path}
                        title={competition.name}
                      />
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </div>

          <div {...applyStyles(layoutStyles.heroSection)}>
            {/* The hero cover is this page's largest paint: the only image fetched first. */}
            <img
              alt=""
              aria-hidden="true"
              data-outline="none"
              fetchPriority="high"
              height={558}
              src={backgroundMatchUrl}
              width={1024}
              {...applyStyles(layoutStyles.heroBackdrop)}
            />
            <div aria-hidden="true" {...applyStyles(layoutStyles.heroWash)} />
            <div
              {...applyStyles(
                layoutStyles.container,
                layoutStyles.hero,
                hasCompactHeader && stylex.defaultMarker(),
              )}
            >
              <div
                {...applyStyles(layoutStyles.heroMain, hasCompactHeader && compactHeader.identity)}
              >
                {pending ? (
                  <Skeleton
                    {...applyStyles(
                      layoutStyles.coverFrame,
                      hasCompactHeader && compactHeader.artwork,
                    )}
                  />
                ) : (
                  <CompetitionArtwork
                    key={competition.coverImageUrl ?? competition.coverPreset}
                    competition={competition}
                    compact={hasCompactHeader}
                  />
                )}
                <div
                  {...applyStyles(layoutStyles.heroCopy, hasCompactHeader && compactHeader.copy)}
                >
                  <Eyebrow className={hasCompactHeader && compactHeader.edition}>
                    {editionText ?? t("portal.header.eyebrow")}
                  </Eyebrow>
                  <div
                    {...applyStyles(
                      layoutStyles.titleRow,
                      hasCompactHeader && compactHeader.titleRow,
                    )}
                  >
                    {pending ? (
                      <>
                        <Skeleton {...applyStyles(boneStyles.titleBone)} />
                        <Skeleton {...applyStyles(boneStyles.badgeBone)} />
                      </>
                    ) : (
                      <>
                        <PageHeaderTitle
                          className={[layoutStyles.title, hasCompactHeader && compactHeader.title]}
                        >
                          {competition.name}
                        </PageHeaderTitle>
                        <Badge
                          className={layoutStyles.statusBadge}
                          variant={PORTAL_STATUS_BADGES[competition.status]}
                        >
                          <span aria-hidden="true" {...applyStyles(layoutStyles.statusDot)} />
                          {t(PORTAL_STATUS_LABELS[competition.status])}
                        </Badge>
                        {competition.status === "finished" && championName ? (
                          <Badge
                            className={[
                              layoutStyles.statusBadge,
                              hasCompactHeader && compactHeader.champion,
                            ]}
                            variant="emphasis"
                          >
                            <TrophyIcon
                              aria-hidden="true"
                              weight="fill"
                              {...applyStyles(layoutStyles.championIcon)}
                            />
                            {t("portal.header.champion", { team: championName })}
                          </Badge>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
                {hasCompactHeader && !pending ? (
                  <details {...applyStyles(compactHeader.toggle, stylex.defaultMarker())}>
                    <summary
                      aria-label={t("portal.header.details")}
                      aria-controls={detailsId}
                      {...applyStyles(compactHeader.trigger)}
                    >
                      <CaretDownIcon
                        aria-hidden="true"
                        size={16}
                        {...applyStyles(compactHeader.caret)}
                      />
                    </summary>
                  </details>
                ) : null}
              </div>

              {!showPendingFacts ? renderDetails("header") : null}
            </div>
          </div>
        </header>

        <PortalNavigation competition={competition} portalRef={portalRef} section={section} />

        <main
          {...applyStyles(
            layoutStyles.container,
            layoutStyles.main,
            isCover && layoutStyles.coverMain,
            showPendingFacts && layoutStyles.pendingMain,
          )}
        >
          {children}
          {showPendingFacts ? (
            <PendingCoverFacts region={region} schedule={schedule} />
          ) : isBracket && !pending ? (
            renderDetails("main")
          ) : null}
        </main>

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
    </>
  );
}
