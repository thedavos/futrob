import { useSyncExternalStore, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ClockPort } from "@futrob/shared-kernel";
import { CaretRightIcon, PulseIcon, SoccerBallIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  hasBrowserWindow,
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
  TextLink,
  Skeleton,
  vis,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PlayerPendingAction } from "@/modules/notifications/presentation/player-pending-action.tsx";
import { PlayerRecentActivity } from "@/modules/notifications/presentation/organization-recent-activity.tsx";
import { HomeBlockError, homeSlotChrome } from "./home-block-error.tsx";
import { homeStyles } from "./home-card.tsx";
import { HomeCompetitionsCard } from "./home-competitions-card.tsx";
import { HomeEaCard } from "./home-ea-card.tsx";
import { HomeHero } from "./home-hero.tsx";
import { HomeInvitationsCard } from "./home-invitations-card.tsx";
import { HomeLastMatchCard } from "./home-last-match-card.tsx";
import { HomePerformance } from "./home-performance.tsx";
import { HomeSkeleton, type HomeSkeletonKind } from "./home-skeletons.tsx";
import {
  useHomeLead,
  usePlayerHome,
  type PlayerHomeSlotStatus,
  type PlayerHomeView,
} from "./use-player-home.ts";

const styles = stylex.create({
  main: { width: "100%", minWidth: 0, containerType: "inline-size" },
  header: { marginBottom: "1rem", alignItems: "center", rowGap: 0 },
  placeholder: { width: "70%", maxWidth: "20rem", height: "1rem" },
  columns: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 48rem)": "minmax(0,1.35fr) minmax(0,1fr)",
    },
    gap: { default: "0.75rem", "@container (min-width: 48rem)": "1.5rem" },
    alignItems: "start",
  },
  stack: { display: "grid", gap: "0.75rem", minWidth: 0, gridTemplateColumns: "minmax(0,1fr)" },
  links: {
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingTop: "0.25rem",
  },
  activity: { marginTop: "1rem" },
  desktopHeader: {
    gridRowEnd: "span 3",
    display: "flex",
    alignItems: "center",
    gap: "1.25rem",
    minWidth: 0,
  },
  desktopClub: {
    minWidth: 0,
    overflowWrap: "anywhere",
    borderInlineStartColor: colors.border,
    borderInlineStartWidth: 1,
    borderInlineStartStyle: "solid",
    paddingInlineStart: "1rem",
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
  },

  crest: { width: "1.625rem", height: "1.75rem" },
  desktop: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1.06fr) minmax(0,1fr)",
    columnGap: "1.25rem",
    rowGap: "1rem",
    alignContent: "start",
  },
  desktopActivity: { gridColumnStart: 1, minWidth: 0 },
  desktopLinks: { gridColumnStart: 2, minWidth: 0 },
  desktopPerformance: { gridColumn: "1 / -1", minWidth: 0 },
  panel: { minWidth: 0, display: "flex", flexDirection: "column" },
});

// Matches media.lg. Render only one set of links, in the visible reading order.
const desktopQuery = "(min-width: 64rem)";
function subscribeDesktop(notify: () => void) {
  if (!window.matchMedia) return () => undefined;
  const query = window.matchMedia(desktopQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

function isDesktop() {
  return hasBrowserWindow() && Boolean(window.matchMedia?.(desktopQuery).matches);
}

export function PlayerHomePage({
  externalClubId,
  profileReady,
  notice,
  clock,
}: {
  readonly externalClubId?: string;
  readonly profileReady: boolean;
  readonly notice?: ReactNode;
  readonly clock?: ClockPort;
}) {
  const home = usePlayerHome(externalClubId, profileReady);
  const { t } = useI18n();
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, () => false);
  const paired =
    desktop &&
    (home.phase === "loading" ||
      (home.phase === "ready" &&
        home.layout.kind === "dashboard" &&
        home.layout.eaCard.kind === "linked"));
  const club = home.phase === "ready" ? home.facts.club : null;
  const title = <PageHeaderTitle>{t("player.home.title")}</PageHeaderTitle>;
  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader className={styles.header}>
        {desktop && club?.kind === "selected" ? (
          <div {...applyStyles(styles.desktopHeader)}>
            {title}
            <PageHeaderDescription className={styles.desktopClub}>
              <ClubCrestAvatar
                name={club.name}
                imageUrl={club.imageUrl}
                framed={false}
                className={styles.crest}
                fallbackClassName={homeStyles.crestFallback}
              />
              {club.name}
            </PageHeaderDescription>
          </div>
        ) : (
          <>
            {title}
            {club?.kind === "selected" ? (
              <PageHeaderDescription>
                {t("player.home.subtitle.activity", { club: club.name })}
              </PageHeaderDescription>
            ) : home.phase === "loading" ? (
              <div role="status">
                <span {...applyStyles(vis.srOnly)}>{t("player.home.subtitle.loading")}</span>
                <Skeleton className={styles.placeholder} />
              </div>
            ) : null}
          </>
        )}
        <PageHeaderActions>
          <TextLink
            text="caption"
            render={<Link to="/player/activity" />}
            className={homeStyles.link}
          >
            <PulseIcon size={17} aria-hidden />
            {t("activity.page.title")}
            <CaretRightIcon size={14} aria-hidden />
          </TextLink>
        </PageHeaderActions>
      </PageHeader>
      {notice}
      <PlayerPendingAction />
      <div {...applyStyles(paired && styles.desktop)}>
        {home.phase === "loading" ? (
          <LoadingGrid paired={paired} />
        ) : home.phase === "error" ? (
          <HomeBlockError onRetry={home.retry} />
        ) : (
          <ReadyGrid home={home} clock={clock} paired={paired} />
        )}
        <div {...applyStyles(paired ? styles.desktopActivity : styles.activity)}>
          <PlayerRecentActivity embedded={paired} />
        </div>
        {paired && home.phase === "loading" ? (
          <div {...applyStyles(styles.desktopLinks)}>
            <HomeSkeleton kind="row" />
            <HomeSkeleton kind="row" />
            <HomeSkeleton kind="row" />
            <HomeSkeleton kind="row" />
          </div>
        ) : null}
        {paired && home.phase === "ready" ? <HomeLinks home={home} paired showMatches /> : null}
      </div>
    </main>
  );
}

function LoadingGrid({ paired }: { readonly paired: boolean }) {
  if (paired)
    return (
      <>
        <HomeSkeleton kind="panel" />
        <HomeSkeleton kind="panel" />
        <div {...applyStyles(styles.desktopPerformance)}>
          <HomeSkeleton kind="form" />
        </div>
      </>
    );
  return (
    <div {...applyStyles(styles.columns)}>
      <HomeSkeleton kind="lead" />
      <div {...applyStyles(styles.stack)}>
        <HomeSkeleton kind="match" />
        <HomeSkeleton kind="form" />
        <HomeSkeleton kind="row" />
        <HomeSkeleton kind="row" />
        <HomeSkeleton kind="row" />
      </div>
    </div>
  );
}

type ReadyHome = Extract<PlayerHomeView, { phase: "ready" }>;

function ReadyGrid({
  home,
  paired,
  clock,
}: {
  readonly paired: boolean;
  readonly home: ReadyHome;
  readonly clock?: ClockPort;
}) {
  const { layout, slots, facts } = home;
  const lead = useHomeLead(layout, clock);
  const personal = lead === "player";
  const fixture = (
    <SlotFrame kind={paired ? "panel" : personal ? "match" : "lead"} status={slots.hero}>
      <HomeHero
        slot={layout.hero}
        desktop={paired}
        compact={personal}
        clubId={facts.club.kind === "selected" ? facts.club.id : undefined}
      />
    </SlotFrame>
  );
  const latest =
    layout.kind === "dashboard" && layout.eaCard.kind === "linked" ? (
      <SlotFrame kind={paired ? "panel" : personal ? "lead" : "match"} status={slots.lastMatch}>
        <HomeLastMatchCard
          slot={layout.lastMatch}
          desktop={paired}
          featured={personal}
          refreshing={home.matchesRefreshing}
          onRefreshMatches={() => void home.refreshMatches()}
        />
      </SlotFrame>
    ) : null;
  const performance =
    layout.performance.kind === "stats" ? (
      <SlotFrame kind="form" status={slots.performance}>
        <HomePerformance slot={layout.performance} />
      </SlotFrame>
    ) : null;
  if (paired)
    return (
      <>
        {latest}
        {fixture}
        {performance ? <div {...applyStyles(styles.desktopPerformance)}>{performance}</div> : null}
      </>
    );
  return (
    <div {...applyStyles(styles.columns)}>
      {personal ? latest : fixture}
      <div {...applyStyles(styles.stack)}>
        {layout.kind === "dashboard" && layout.eaCard.kind === "unlinked" ? (
          <HomeAccount home={home} />
        ) : null}
        {personal ? fixture : latest}
        {performance}
        <HomeLinks home={home} showMatches={personal} />
      </div>
    </div>
  );
}

function HomeAccount({ home }: { readonly home: ReadyHome }) {
  const { layout, slots } = home;
  return (
    <SlotFrame kind="row" status={slots.eaCard}>
      <HomeEaCard slot={layout.eaCard} />
    </SlotFrame>
  );
}

function HomeLinks({
  home,
  paired = false,
  showMatches,
}: {
  readonly home: ReadyHome;
  readonly paired?: boolean;
  readonly showMatches: boolean;
}) {
  const { t } = useI18n();
  const { layout, slots } = home;
  return (
    <div {...applyStyles(styles.links, paired && styles.desktopLinks)}>
      {showMatches ? (
        <Link to="/player/matches" {...applyStyles(homeStyles.row)}>
          <SoccerBallIcon size={22} aria-hidden {...applyStyles(homeStyles.icon)} />
          <span {...applyStyles(homeStyles.label)}>{t("player.matches.title")}</span>
          <CaretRightIcon size={16} aria-hidden {...applyStyles(homeStyles.icon)} />
        </Link>
      ) : null}
      <SlotFrame kind="row" status={slots.competitions}>
        <HomeCompetitionsCard slot={layout.competitions} />
      </SlotFrame>
      <SlotFrame kind="row" status={slots.invitations}>
        <HomeInvitationsCard slot={layout.invitations} />
      </SlotFrame>
      {layout.eaCard.kind === "linked" ? <HomeAccount home={home} /> : null}
    </div>
  );
}

function SlotFrame({
  children,
  kind,
  status,
}: {
  readonly children: ReactNode;
  readonly kind: HomeSkeletonKind;
  readonly status: PlayerHomeSlotStatus;
}) {
  if (status.kind === "loading") return <HomeSkeleton kind={kind} />;
  if (status.kind === "error") return <HomeBlockError onRetry={status.retry} />;
  return (
    <div {...applyStyles(kind === "panel" && styles.panel)}>
      {homeSlotChrome(status)}
      {children}
    </div>
  );
}
