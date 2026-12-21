"use client";

import { useContext, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  CaretRightIcon,
  CheckCircleIcon,
  CircleNotchIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { applyStyles, Button, Heading, PageHeader, PageHeaderTitle, typography } from "@futrob/ui";
import {
  asEaSearchPlatform,
  gamePlatformForEaSearchLogo,
  type PlayerExternalClubAssociationDto as Club,
  type PlayerGameAccountDto,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import controller from "@/assets/game-controller.svg";
import pitch from "@/assets/background-match.webp";
import stadium from "@/assets/landing-stadium.webp";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { EaLogo } from "@/shared/presentation/ea-logo.tsx";
import { eaPlatformLabel } from "@/modules/game-data/presentation/ea-club-search-meta.ts";
import { PlatformLogo } from "@/shared/presentation/platform-logo.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { WorkspaceSelectionContext } from "@/shared/presentation/shell/workspace-selection-context.ts";
import {
  personalWorkspaceSelection,
  WORKSPACE_SELECTION_KIND,
} from "@/shared/presentation/shell/workspace-selection.ts";
import { styles } from "./player-game-accounts-page.styles.ts";
import { GameDataSetupSection } from "./player-game-data-setup-section.tsx";
import { ClubDestinations, PlayerInvitationsLink } from "./player-game-data-destinations.tsx";
import { AddClubDialog } from "./add-club-dialog.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { useClubFeedback } from "./club-association-feedback.tsx";
import { EditGameAccountDialog } from "./edit-game-account-dialog.tsx";
import { GameDataPageSkeleton } from "./player-game-accounts-skeleton.tsx";
import { useMyPlayerProfileQuery } from "./player-queries.ts";
import { platformLabel } from "./platform-label.ts";

export function PlayerGameAccountsPage() {
  const { t } = useI18n();
  const profile = useMyPlayerProfileQuery();
  const [addOpen, setAddOpen] = useState(false);
  const addClub = () => setAddOpen(true);
  const [setupOpen, setSetupOpen] = useState(false);
  const account = profile.data?.gameAccounts[0];
  const clubs = profile.data?.externalClubs ?? [];
  const denied =
    profile.error instanceof FutrobApiError && [401, 403].includes(profile.error.status);
  const canRefresh = !denied && !setupOpen && clubs.length > 0;
  const refresh = () => void profile.refetch();

  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader className={styles.header}>
        <PageHeaderTitle>{t("player.nav.gameData")}</PageHeaderTitle>
        {profile.isSuccess && !account && !clubs.length && !setupOpen ? (
          <Button type="button" dense variant="outline" onClick={addClub}>
            <PlusIcon aria-hidden size={16} />
            {t("shell.workspace.addClub")}
          </Button>
        ) : null}
        {canRefresh ? (
          <Button
            type="button"
            variant="ghost"
            disabled={profile.isFetching}
            onClick={refresh}
            className={styles.refresh}
          >
            {profile.isFetching ? (
              <CircleNotchIcon aria-hidden size={16} {...applyStyles(styles.spinner)} />
            ) : (
              <ArrowsClockwiseIcon aria-hidden size={16} />
            )}
            <span {...applyStyles(styles.compactLabel)}>
              {t(profile.isFetching ? "player.gameData.refreshing" : "player.gameData.refresh")}
            </span>
          </Button>
        ) : null}
      </PageHeader>
      {denied ? (
        <AccessDeniedState
          exit={{ label: t("notFound.visitor.action"), link: <Link to="/player" /> }}
        />
      ) : (
        <>
          {profile.isError ? (
            <RetryAlert message={t("player.gameData.error")} retry={refresh} t={t} />
          ) : null}
          {profile.isPending ? (
            <GameDataPageSkeleton />
          ) : setupOpen || (profile.isSuccess && !account && !clubs.length) ? (
            <GameDataSetupSection onActiveChange={setSetupOpen} />
          ) : profile.data ? (
            <GameDataBoard account={account} clubs={clubs} addClub={addClub} />
          ) : null}
          <AddClubDialog open={addOpen} onOpenChange={setAddOpen} />
        </>
      )}
    </main>
  );
}

function GameDataBoard({
  addClub,
  account,
  clubs,
}: {
  readonly account: PlayerGameAccountDto | undefined;
  readonly addClub: () => void;
  readonly clubs: readonly Club[];
}) {
  const { t } = useI18n();
  const workspace = useContext(WorkspaceSelectionContext);
  const [localId, setLocalId] = useState<string>();
  const [editOpen, setEditOpen] = useState(false);
  const cover = useRef<HTMLElement>(null);
  const preferredId =
    workspace?.selection.kind === WORKSPACE_SELECTION_KIND.personal
      ? workspace.selection.externalClubId
      : localId;
  const active = clubs.find((club) => club.externalClubId === preferredId) ?? clubs[0];
  // Only exchange the clicked row with the cover. Keep the rest of the list in place.
  const [slots, setSlots] = useState<readonly string[]>([]);
  const remaining = new Map(
    clubs.filter((club) => club !== active).map((club) => [club.externalClubId, club]),
  );
  const others: Club[] = [];
  for (const id of slots) {
    const club = remaining.get(id);
    if (club) {
      others.push(club);
      remaining.delete(id);
    }
  }
  others.push(...remaining.values());

  function selectClub(next: Club) {
    if (!active) return;
    setSlots(others.map((club) => (club === next ? active.externalClubId : club.externalClubId)));
    if (workspace) workspace.select(personalWorkspaceSelection(next.externalClubId));
    else setLocalId(next.externalClubId);
    cover.current?.focus({ preventScroll: true });
    cover.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div {...applyStyles(styles.board)}>
      <section
        ref={cover}
        tabIndex={-1}
        aria-label={active?.externalClubName ?? t("player.home.hero.selectClub.title")}
        {...applyStyles(styles.panel, styles.cover, !active && styles.noClub)}
      >
        <img
          alt=""
          data-outline="none"
          src={stadium}
          {...applyStyles(styles.photo, !active && styles.dim)}
        />
        {active ? (
          <>
            <span {...applyStyles(typography.body, styles.active)}>
              <CheckCircleIcon aria-hidden size={18} />
              {t("player.gameData.clubs.active")}
            </span>
            <div aria-live="polite" aria-atomic="true" {...applyStyles(styles.team)}>
              <ClubIdentity club={active} featured />
            </div>
            <ClubDestinations />
          </>
        ) : (
          <>
            <Heading as="h2">{t("player.home.hero.selectClub.title")}</Heading>
            <p {...applyStyles(typography.body, styles.intro)}>
              {t("player.home.hero.selectClub.subtitle")}
            </p>
            <Button type="button" onClick={addClub}>
              <MagnifyingGlassIcon aria-hidden size={16} />
              {t("player.home.cta.selectClub")}
            </Button>
          </>
        )}
      </section>
      <PlayerIdentifier account={account} onEdit={() => setEditOpen(true)} />
      {active ? <OtherClubs clubs={others} onSelect={selectClub} onAdd={addClub} /> : null}
      <PlayerInvitationsLink standalone={!active} />
      <EditGameAccountDialog account={account} open={editOpen} onOpenChange={setEditOpen} />
    </div>
  );
}

function PlayerIdentifier({
  account,
  onEdit,
}: {
  readonly account: PlayerGameAccountDto | undefined;
  readonly onEdit: () => void;
}) {
  const { t } = useI18n();
  const label = t(
    account ? "player.gameData.identifier.edit" : "player.gameData.identifier.register",
  );
  return (
    <section
      aria-label={t("player.gameData.identifier.title")}
      {...applyStyles(styles.panel, styles.identity)}
    >
      <img alt="" data-outline="none" src={pitch} {...applyStyles(styles.texture)} />
      <img alt="" data-outline="none" src={controller} {...applyStyles(styles.controller)} />
      <div {...applyStyles(typography.body, styles.label)}>
        <EaLogo width={22} height={22} />
        {t("onboarding.account.identifier.label")}
      </div>
      <div {...applyStyles(styles.copy)}>
        {account ? (
          <>
            <strong {...applyStyles(typography.heading, styles.identifier)}>
              {account.identifier}
            </strong>
            <span {...applyStyles(typography.body, styles.platform)}>
              <PlatformLogo width={21} height={21} platform={account.platform} />
              {platformLabel(account.platform)}
            </span>
          </>
        ) : (
          <span {...applyStyles(typography.body, styles.platform)}>
            {t("player.gameData.identifier.empty")}
          </span>
        )}
      </div>
      <Button
        type="button"
        className={[styles.edit, !account && styles.register]}
        onClick={onEdit}
        variant="outline"
        aria-label={label}
      >
        {account ? <PencilSimpleIcon aria-hidden size={16} /> : <PlusIcon aria-hidden size={16} />}
        {account ? (
          <>
            <span {...applyStyles(styles.longLabel)}>{label}</span>
            <span {...applyStyles(styles.shortLabel)}>{t("common.edit")}</span>
          </>
        ) : (
          label
        )}
      </Button>
    </section>
  );
}

function ClubIdentity({
  club,
  featured = false,
}: {
  readonly club: Club;
  readonly featured?: boolean;
}) {
  const { t, locale } = useI18n();
  const recent = useClubFeedback()?.recentId === club.externalClubId;
  const date = club.associatedAt ? new Date(club.associatedAt) : null;
  const platform = asEaSearchPlatform(club.platform);
  return (
    <>
      <ClubCrestAvatar
        className={[styles.crest, featured && styles.featuredCrest]}
        name={club.externalClubName}
        imageUrl={club.imageUrl}
      />
      <span {...applyStyles(styles.copy)}>
        <strong {...applyStyles(featured ? typography.heading : typography.body, styles.name)}>
          {club.externalClubName}
        </strong>
        <span {...applyStyles(typography.caption, styles.meta, featured && styles.bright)}>
          {t("player.gameData.clubs.meta", { id: club.externalClubId })}
          {platform ? (
            <span
              role="img"
              aria-label={eaPlatformLabel(platform)}
              title={eaPlatformLabel(platform)}
              {...applyStyles(styles.mark)}
            >
              <PlatformLogo
                width={15}
                height={15}
                platform={gamePlatformForEaSearchLogo(platform)}
              />
            </span>
          ) : (
            <span>{eaPlatformLabel(club.platform)}</span>
          )}
          {date && !Number.isNaN(date.getTime()) ? (
            <span>
              {t("player.gameData.clubs.associatedOn", {
                date: getDateTimeFormat(locale, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                }).format(date),
              })}
            </span>
          ) : null}
          {recent ? (
            <strong {...applyStyles(styles.active)}>{t("player.gameData.clubs.new")}</strong>
          ) : null}
        </span>
      </span>
    </>
  );
}

// Reveal a new row inside a long list without moving the page or changing focus.
function revealClub(row: HTMLLIElement | null) {
  const list = row?.parentElement;
  if (!row || !list) return;
  const bounds = list.getBoundingClientRect();
  const item = row.getBoundingClientRect();
  if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  else if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
}

function OtherClubs({
  clubs,
  onSelect,
  onAdd,
}: {
  readonly clubs: readonly Club[];
  readonly onSelect: (club: Club) => void;
  readonly onAdd: () => void;
}) {
  const { t } = useI18n();
  const recentId = useClubFeedback()?.recentId;
  return (
    <section>
      <div {...applyStyles(styles.sectionHeader)}>
        <Heading as="h2" className={typography.title}>
          {t(clubs.length ? "player.gameData.clubs.other" : "player.gameData.clubs.title")}
        </Heading>
        {clubs.length ? (
          <Button type="button" variant="link" className={styles.add} onClick={onAdd}>
            <PlusIcon aria-hidden size={16} />
            {t("shell.workspace.addClub")}
          </Button>
        ) : null}
      </div>
      {clubs.length ? (
        <ul {...applyStyles(styles.panel, styles.list)}>
          {clubs.map((club, index) => (
            <li
              ref={club.externalClubId === recentId ? revealClub : undefined}
              key={club.externalClubId}
              {...applyStyles(index > 0 && styles.divider)}
            >
              <button type="button" {...applyStyles(styles.row)} onClick={() => onSelect(club)}>
                <ClubIdentity club={club} />
                <span {...applyStyles(typography.caption, styles.choose)}>
                  <span {...applyStyles(styles.compactLabel)}>
                    {t("player.gameData.clubs.use")}
                  </span>
                  <ArrowRightIcon aria-hidden size={15} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" {...applyStyles(styles.panel, styles.row)} onClick={onAdd}>
          <span {...applyStyles(styles.circle)}>
            <PlusIcon aria-hidden size={20} />
          </span>
          <span {...applyStyles(styles.copy)}>
            <strong>{t("player.gameData.clubs.associate")}</strong>
            <span {...applyStyles(typography.caption, styles.meta)}>
              {t("player.gameData.clubs.search")}
            </span>
          </span>
          <CaretRightIcon aria-hidden size={16} />
        </button>
      )}
    </section>
  );
}
