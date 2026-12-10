import { useId, type MouseEvent } from "react";
import type { PlayerGameAccountDto } from "@futrob/api-contracts";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { CaretRightIcon, ChartBarIcon, GameControllerIcon } from "@phosphor-icons/react";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Badge,
  Button,
  Caption,
  SectionTitle,
  Text,
} from "@futrob/ui";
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
import { styles as accountStyles } from "./account.styles.ts";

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
  accountRow: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    minWidth: 0,
    minHeight: "var(--control-height-touch)",
    paddingBlock: "0.5rem",
    borderBottomWidth: { default: 1, ":last-child": 0 },
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  platform: {
    width: "1.25rem",
    height: "1.25rem",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
  accountCopy: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
  },
  badge: { flexShrink: 0 },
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
 * Profile body: name editor, linked EA accounts and shortcuts. `onNavigate` runs before a
 * shortcut navigates, so an overlay can close itself first.
 */
export function ProfileContent({
  identity,
  accounts,
  onNavigate,
}: ProfileStates & { readonly onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const { t } = useI18n();
  const gamesHeading = useId();
  const loading = identity.status === "pending" || accounts.status === "pending";
  useLiveStatus(loading ? t("profile.loading") : "");
  return (
    <>
      {identity.status === "pending" ? (
        <PlayerProfileIdentitySkeleton />
      ) : identity.status === "ready" ? (
        <ProfileEditor identity={identity.user} save={identity.save} />
      ) : (
        <Alert role="alert" variant="destructive">
          <AlertDescription>{t("profile.loadError")}</AlertDescription>
        </Alert>
      )}
      <section {...applyStyles(accountStyles.section)} aria-labelledby={gamesHeading}>
        <SectionTitle id={gamesHeading}>{t("profile.games")}</SectionTitle>
        {accounts.status === "pending" ? (
          <PlayerProfileAccountsSkeleton />
        ) : accounts.status === "error" ? (
          <Alert variant="destructive">
            <AlertDescription>{t("profile.gamesError")}</AlertDescription>
            <Button onClick={accounts.retry} variant="outline">
              {t("account.retry")}
            </Button>
          </Alert>
        ) : accounts.items.length ? (
          <ul {...applyStyles(styles.list)}>
            {accounts.items.map((account) => (
              <GameAccountRow account={account} key={account.id} />
            ))}
          </ul>
        ) : (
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
              <Link onClick={onNavigate} to="/player/statistics" {...applyStyles(styles.linkRow)}>
                <ChartBarIcon aria-hidden {...applyStyles(styles.linkIcon)} />
                <span {...applyStyles(styles.linkLabel)}>{t("profile.statistics")}</span>
                <CaretRightIcon aria-hidden {...applyStyles(styles.chevron)} />
              </Link>
            </li>
          </ul>
        </nav>
      </section>
    </>
  );
}

function GameAccountRow({ account }: { readonly account: PlayerGameAccountDto }) {
  const platform = platformLabel(account.platform);
  const logo = applyStyles(styles.platform);
  return (
    <li {...applyStyles(styles.accountRow)}>
      <PlatformLogo className={logo.className} platform={account.platform} style={logo.style} />
      <span {...applyStyles(styles.accountCopy)}>
        <Text as="span" truncate weight="medium">
          {account.identifier}
        </Text>
        <Caption>{platform}</Caption>
      </span>
      <Badge className={styles.badge} variant="outline">
        {formatProviderGameEdition(account.gameEdition)}
      </Badge>
    </li>
  );
}
