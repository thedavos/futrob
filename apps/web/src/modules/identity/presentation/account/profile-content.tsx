import type { MouseEvent } from "react";
import type { PlayerGameAccountDto } from "@futrob/api-contracts";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { CaretRightIcon, ChartBarIcon, GameControllerIcon } from "@phosphor-icons/react";
import { Alert, AlertDescription, applyStyles, Badge, Button, Caption } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { authClient } from "@/modules/identity/auth-client.ts";
import { useMyPlayerProfileQuery } from "@/modules/teams/presentation/player-queries.ts";
import { platformLabel } from "@/modules/teams/presentation/platform-label.ts";
import { formatProviderGameEdition } from "@/modules/game-data/presentation/ea-club-search-meta.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useLiveStatus } from "@/shared/presentation/live-status-region.tsx";
import { PlatformLogo } from "@/shared/presentation/platform-logo.tsx";
import { ProfileEditor, type ProfileIdentity } from "./profile-editor.tsx";
import {
  PlayerProfileAccountsSkeleton,
  PlayerProfileIdentitySkeleton,
} from "./player-profile-skeleton.tsx";
import { SettingRow, SettingsGroup } from "./setting-row.tsx";

export type ProfileIdentityState =
  | { readonly status: "pending" | "error" }
  | {
      readonly status: "ready";
      readonly user: ProfileIdentity;
      readonly save: (name: string) => Promise<void>;
    };

export type ProfileAccountsState =
  | { readonly status: "pending" }
  | { readonly status: "error"; readonly retry: () => void }
  | { readonly status: "ready"; readonly items: readonly PlayerGameAccountDto[] };

export interface ProfileStates {
  readonly identity: ProfileIdentityState;
  readonly accounts: ProfileAccountsState;
}

/** The session name editor and the EA accounts query, shared by the overlay and the page. */
export function useProfileStates(): ProfileStates {
  const session = authClient.useSession();
  const profile = useMyPlayerProfileQuery();
  const user = session.data?.user;
  return {
    identity: session.isPending
      ? { status: "pending" }
      : user
        ? {
            status: "ready",
            user,
            save: async (name) => {
              const result = await authClient.updateUser({ name });
              if (result.error) throw new Error(result.error.code ?? "update_user_failed");
              // Better Auth keeps the cached session on a failed refetch. Publish the
              // confirmed name to both editors without replacing a newer identity.
              const store = authClient.$store.atoms.session;
              const current: typeof session = store.get();
              if (current.data?.user.id === user.id && current.data.user.name === user.name) {
                store.set({
                  ...current,
                  data: { ...current.data, user: { ...current.data.user, name } },
                });
              }
              await session.refetch();
            },
          }
        : { status: "error" },
    accounts: profile.isPending
      ? { status: "pending" }
      : profile.isError
        ? { status: "error", retry: () => void profile.refetch() }
        : { status: "ready", items: profile.data.gameAccounts },
  };
}

const styles = stylex.create({
  list: {
    display: "flex",
    flexDirection: "column",
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  platform: {
    width: "1.25rem",
    height: "1.25rem",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
  linkRow: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    minHeight: "var(--control-height-touch)",
    paddingInline: "0.75rem",
    marginInline: "-0.75rem",
    borderRadius: "var(--corner-lg)",
    color: colors.foreground,
    textDecoration: "none",
    fontSize: "0.875rem",
    fontWeight: 500,
    backgroundColor: { default: "transparent", ":hover": colors.muted },
    transitionProperty: "background-color",
    transitionDuration: "var(--duration-normal)",
    transitionTimingFunction: "var(--ease-emphasized)",
    outlineWidth: 0,
    outlineStyle: "none",
    boxShadow: {
      default: null,
      ":focus-visible": "0 0 0 2px color-mix(in oklab, var(--ring) 25%, transparent)",
    },
  },
  linkIcon: { width: "1.25rem", height: "1.25rem", flexShrink: 0, color: colors.mutedForeground },
  linkLabel: { flexGrow: 1, minWidth: 0 },
  chevron: { width: "1rem", height: "1rem", flexShrink: 0, color: colors.mutedForeground },
});

/**
 * Profile body: visible identity, linked EA accounts and shortcuts. `onNavigate` runs before a
 * shortcut navigates, so an overlay can close itself first. `headingLevel` follows the page
 * (`h2` under its `h1`) or the Account dialog (`h3` under its title).
 */
export function ProfileContent({
  identity,
  accounts,
  onNavigate,
  headingLevel = "h2",
}: ProfileStates & {
  readonly onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void;
  readonly headingLevel?: "h2" | "h3";
}) {
  const { t } = useI18n();
  const loading = identity.status === "pending" || accounts.status === "pending";
  useLiveStatus(loading ? t("profile.loading") : "");
  const ready = accounts.status === "ready" && accounts.items.length > 0;
  return (
    <>
      {identity.status === "pending" ? (
        <PlayerProfileIdentitySkeleton />
      ) : identity.status === "ready" ? (
        <ProfileEditor headingLevel={headingLevel} identity={identity.user} save={identity.save} />
      ) : (
        <Alert role="alert" variant="destructive">
          <AlertDescription>{t("profile.loadError")}</AlertDescription>
        </Alert>
      )}
      <SettingsGroup
        footer={
          <>
            {accounts.status === "pending" ? (
              <PlayerProfileAccountsSkeleton />
            ) : accounts.status === "error" ? (
              <Alert variant="destructive">
                <AlertDescription>{t("profile.gamesError")}</AlertDescription>
                <Button onClick={accounts.retry} variant="outline">
                  {t("account.retry")}
                </Button>
              </Alert>
            ) : ready ? null : (
              <Caption>{t("profile.gamesEmpty")}</Caption>
            )}
            <nav aria-label={t("profile.shortcuts")}>
              <ul {...applyStyles(styles.list)}>
                <li>
                  <Link
                    onClick={onNavigate}
                    to="/player/game-accounts"
                    {...applyStyles(styles.linkRow)}
                  >
                    <GameControllerIcon aria-hidden {...applyStyles(styles.linkIcon)} />
                    <span {...applyStyles(styles.linkLabel)}>{t("profile.gameData")}</span>
                    <CaretRightIcon aria-hidden {...applyStyles(styles.chevron)} />
                  </Link>
                </li>
                <li>
                  <Link
                    onClick={onNavigate}
                    to="/player/statistics"
                    {...applyStyles(styles.linkRow)}
                  >
                    <ChartBarIcon aria-hidden {...applyStyles(styles.linkIcon)} />
                    <span {...applyStyles(styles.linkLabel)}>{t("profile.statistics")}</span>
                    <CaretRightIcon aria-hidden {...applyStyles(styles.chevron)} />
                  </Link>
                </li>
              </ul>
            </nav>
          </>
        }
        headingLevel={headingLevel}
        list
        title={t("profile.games")}
      >
        {ready
          ? accounts.items.map((account) => <GameAccountRow account={account} key={account.id} />)
          : null}
      </SettingsGroup>
    </>
  );
}

function GameAccountRow({ account }: { readonly account: PlayerGameAccountDto }) {
  const logo = applyStyles(styles.platform);
  return (
    <SettingRow
      as="li"
      control="fit"
      description={platformLabel(account.platform)}
      label={account.identifier}
      leading={
        <PlatformLogo className={logo.className} platform={account.platform} style={logo.style} />
      }
    >
      <Badge variant="outline">{formatProviderGameEdition(account.gameEdition)}</Badge>
    </SettingRow>
  );
}
