import { useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import type { ClockPort } from "@futrob/shared-kernel";
import { CaretRightIcon, PulseIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  hasBrowserWindow,
  PageHeader,
  PageHeaderActions,
  PageHeaderTitle,
  TextLink,
  LoadingIndicator,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { usePlayerPendingAction } from "@/modules/notifications/presentation/player-pending-action.tsx";
import { PlayerRecentActivity } from "@/modules/notifications/presentation/organization-recent-activity.tsx";
import { HomeBlockError, SlotFrame } from "./home-block-error.tsx";
import { homeStyles } from "./home-card.tsx";
import { lastOutcomes } from "@/modules/statistics/presentation/player-profile/player-profile-model.ts";
import { HomeAccount, HomeLinks } from "./home-links.tsx";
import type { Verification } from "@/modules/identity/presentation/email-verification.tsx";
import { HomeNotices } from "./home-notices.tsx";
import { StadiumHero, CompetitionShortcut, PlayerShortcut } from "./player-stadium.tsx";
import { HomeHero } from "./home-hero.tsx";
import { HomeCompetitionsCard } from "./home-competitions-card.tsx";
import { HomeLastMatchCard } from "./home-last-match-card.tsx";
import { HomeForm, HomePerformance } from "./home-performance.tsx";
import { HomeSkeleton } from "./home-skeletons.tsx";
import { useHomeLead, usePlayerHome, type PlayerHomeView } from "./use-player-home.ts";

const styles = stylex.create({
  main: { width: "100%", minWidth: 0, containerType: "inline-size" },
  header: { marginBottom: "1rem", alignItems: "center", rowGap: 0 },
  actions: { gridRowEnd: "span 1" },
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
  activity: { marginTop: "1rem", display: { default: "block", ":empty": "none" } },
  shortcuts: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      "@container (min-width: 48rem)": "repeat(2,minmax(0,1fr))",
    },
    gap: "1rem",
    marginTop: "1rem",
  },

  desktop: {
    display: "grid",
    gridTemplateColumns: "repeat(2,minmax(0,1fr))",
    columnGap: "1.25rem",
    rowGap: "1rem",
    alignContent: "start",
  },
  panels: {
    gridColumn: "1 / -1",
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2,minmax(0,1fr))",
      "@container (min-width: 56rem)": "minmax(0,1.45fr) minmax(0,1fr)",
    },
    gap: "1rem",
  },
  bottom: { gridColumn: "1 / -1", display: "flex", gap: "1.25rem" },
  desktopActivity: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    display: { default: "block", ":empty": "none" },
  },
  desktopLinks: { gridColumnEnd: -1, minWidth: 0 },
  desktopSide: { flexGrow: 1, flexBasis: 0, alignContent: "start" },
  desktopPerformance: { gridColumn: "1 / -1", minWidth: 0 },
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
  viewerName,
  verification,
  onDismissClubFailure,
  clock,
}: {
  readonly externalClubId?: string;
  readonly profileReady: boolean;
  readonly viewerName?: string;
  readonly verification?: Verification;
  readonly onDismissClubFailure?: () => void;
  readonly clock?: ClockPort;
}) {
  const home = usePlayerHome(externalClubId, profileReady, clock);
  const pending = usePlayerPendingAction(clock);
  // Keep two notices at most. A displaced invitation stays in the shortcuts.
  const failure = !externalClubId ? onDismissClubFailure : undefined;
  const showInvite =
    home.phase === "ready" &&
    home.layout.kind !== "dashboard" &&
    home.facts.pendingInvitations > 0 &&
    home.slots.invitations.kind === "ready" &&
    [pending, failure, verification].filter(Boolean).length < 2;
  const { t } = useI18n();
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, () => false);
  const waiting =
    home.phase === "loading" ||
    (home.phase === "ready" &&
      (home.slots.competitions.kind === "loading" ||
        home.slots.invitations.kind === "loading" ||
        (home.layout.kind === "dashboard" &&
          (home.slots.hero.kind === "loading" ||
            (home.layout.eaCard.kind === "linked" && home.slots.lastMatch.kind === "loading") ||
            (home.layout.performance.kind === "stats" &&
              home.slots.performance.kind === "loading")))));
  const paired =
    desktop &&
    ((home.phase === "loading" && !!externalClubId) ||
      (home.phase === "ready" &&
        home.layout.kind === "dashboard" &&
        home.layout.eaCard.kind === "linked"));
  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader className={styles.header}>
        <PageHeaderTitle>{t("player.home.title")}</PageHeaderTitle>
        <PageHeaderActions className={styles.actions}>
          {waiting ? <LoadingIndicator compact label={t("player.home.subtitle.loading")} /> : null}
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
      <HomeNotices
        pending={pending}
        failure={failure}
        verification={verification}
        invitation={
          showInvite
            ? { team: home.invitationTeam, count: home.facts.pendingInvitations }
            : undefined
        }
      />
      <div {...applyStyles(paired && styles.desktop)}>
        {home.phase === "loading" ? (
          externalClubId ? (
            <LoadingGrid paired={paired} />
          ) : (
            <HomeSkeleton kind="row" />
          )
        ) : home.phase === "error" ? (
          <HomeBlockError onRetry={home.retry} />
        ) : home.layout.kind !== "dashboard" ? (
          <>
            <SlotFrame kind="lead" status={home.slots.eaCard}>
              <StadiumHero
                name={viewerName}
                linked={home.facts.ea.kind === "linked"}
                urgent={pending?.kind === "action"}
                onDismissClubFailure={failure}
              />
            </SlotFrame>
            <div {...applyStyles(styles.shortcuts)}>
              <SlotFrame kind="row" status={home.slots.competitions}>
                <CompetitionShortcut hasCompetitions={home.facts.competitions.length > 0} />
              </SlotFrame>
              <SlotFrame kind="row" status={home.slots.invitations}>
                <PlayerShortcut
                  ea={home.facts.ea}
                  invitationShown={showInvite}
                  count={home.facts.pendingInvitations}
                />
              </SlotFrame>
            </div>
          </>
        ) : (
          <ReadyGrid home={home} clock={clock} paired={paired} />
        )}
        {!paired || home.phase !== "ready" ? (
          <div {...applyStyles(paired ? styles.desktopActivity : styles.activity)}>
            <PlayerRecentActivity />
          </div>
        ) : null}
        {paired && home.phase === "loading" ? (
          <div {...applyStyles(styles.desktopLinks)}>
            <HomeSkeleton kind="row" />
            <HomeSkeleton kind="row" />
            <HomeSkeleton kind="row" />
            <HomeSkeleton kind="row" />
          </div>
        ) : null}
      </div>
    </main>
  );
}

function LoadingGrid({ paired }: { readonly paired: boolean }) {
  if (paired)
    return (
      <>
        <HomeSkeleton kind="panel" />
        <HomeSkeleton kind="panel" latest />
        <div {...applyStyles(styles.desktopPerformance)}>
          <HomeSkeleton kind="form" />
        </div>
      </>
    );
  return (
    <div {...applyStyles(styles.columns)}>
      <HomeSkeleton kind="lead" />
      <div {...applyStyles(styles.stack)}>
        <HomeSkeleton kind="match" latest />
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
    <SlotFrame
      key="fixture"
      kind={paired ? "panel" : personal ? "match" : "lead"}
      status={slots.hero}
    >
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
      <SlotFrame
        key="latest"
        latest
        kind={paired ? "panel" : personal ? "lead" : "match"}
        status={slots.lastMatch}
      >
        <HomeLastMatchCard
          slot={layout.lastMatch}
          clubName={facts.club.kind === "selected" ? facts.club.name : undefined}
          gamertag={layout.eaCard.gamertag}
          desktop={paired}
          featured={personal}
          refreshing={home.matchesRefreshing}
          onRefreshMatches={() => void home.refreshMatches()}
        />
      </SlotFrame>
    ) : null;
  const recent =
    layout.performance.kind === "stats"
      ? lastOutcomes(layout.performance.profile?.evolution ?? [], 5)
      : [];
  const separateForm =
    paired &&
    personal &&
    recent.length > 0 &&
    slots.performance.kind !== "error" &&
    slots.performance.kind !== "loading";
  const performance =
    layout.performance.kind === "stats" ? (
      <SlotFrame kind="form" status={slots.performance}>
        <HomePerformance slot={layout.performance} recent={separateForm ? [] : recent} />
      </SlotFrame>
    ) : null;
  const competitions =
    layout.competitions.kind === "list" ? (
      <SlotFrame kind="row" status={slots.competitions}>
        <HomeCompetitionsCard slot={layout.competitions} />
      </SlotFrame>
    ) : null;
  const shortcuts = (
    <HomeLinks home={home} paired={paired} showMatches={paired ? !separateForm : personal} />
  );
  if (paired)
    return (
      <>
        <div {...applyStyles(styles.panels)}>
          {personal ? latest : fixture}
          {separateForm ? (
            <div {...applyStyles(styles.stack)}>
              {fixture}
              <HomeForm recent={recent} />
            </div>
          ) : personal ? (
            fixture
          ) : (
            latest
          )}
        </div>
        {performance ? <div {...applyStyles(styles.desktopPerformance)}>{performance}</div> : null}
        <div {...applyStyles(styles.bottom)}>
          <div {...applyStyles(styles.desktopActivity)}>
            <PlayerRecentActivity />
          </div>
          <div {...applyStyles(styles.stack, styles.desktopSide)}>
            {competitions}
            {shortcuts}
          </div>
        </div>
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
        {competitions}
        {shortcuts}
      </div>
    </div>
  );
}
