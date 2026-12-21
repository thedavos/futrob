import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import type { MouseEvent } from "react";
import type { PlayerGameAccountDto } from "@futrob/api-contracts";
import { Link } from "@tanstack/react-router";
import statsImage from "@/assets/illustration-my-stats.webp";
import { CaretRightIcon, ArrowUpRightIcon, PlusIcon } from "@phosphor-icons/react";
import {
  Alert,
  AlertDescription,
  applyStyles,
  LoadingIndicator,
  Button,
  Caption,
  SectionTitle,
  typography,
} from "@futrob/ui";
import { authClient } from "@/modules/identity/auth-client.ts";
import { useMyPlayerProfileQuery } from "@/modules/teams/presentation/player-queries.ts";
import { platformLabel } from "@/modules/teams/presentation/platform-label.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useLiveStatus } from "@/shared/presentation/live-status-region.tsx";
import { PlatformLogo } from "@/shared/presentation/platform-logo.tsx";
import { ProfileEditor, type ProfileIdentity } from "./profile-editor.tsx";
import {
  PlayerProfileAccountsSkeleton,
  PlayerProfileIdentitySkeleton,
} from "./player-profile-skeleton.tsx";
import { styles } from "./profile.styles.ts";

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
  const empty = accounts.status === "ready" && !accounts.items.length;
  return (
    <div {...applyStyles(styles.content)}>
      {loading ? <LoadingIndicator decorative label={t("profile.loading")} /> : null}
      {identity.status === "pending" ? (
        <PlayerProfileIdentitySkeleton />
      ) : identity.status === "ready" ? (
        <ProfileEditor headingLevel={headingLevel} identity={identity.user} save={identity.save} />
      ) : (
        <Alert role="alert" variant="destructive">
          <AlertDescription>{t("profile.loadError")}</AlertDescription>
        </Alert>
      )}
      <section aria-label={t("profile.games")}>
        <div {...applyStyles(styles.heading)}>
          <SectionTitle as={headingLevel} className={styles.sectionTitle}>
            {t("profile.games")}
          </SectionTitle>
          {!empty && (
            <Link
              to="/player/game-accounts"
              onClick={onNavigate}
              aria-label={t("profile.gameData")}
              {...applyStyles(styles.link, styles.manage)}
            >
              {t("profile.manage")} <ArrowUpRightIcon aria-hidden="true" size={16} />
            </Link>
          )}
        </div>
        {accounts.status === "pending" ? (
          <PlayerProfileAccountsSkeleton />
        ) : accounts.status === "error" ? (
          <RetryAlert
            t={t}
            message={t("profile.gamesError")}
            retry={accounts.retry}
            actionLabel={t("account.retry")}
          />
        ) : empty ? (
          <div {...applyStyles(styles.empty)}>
            <span {...applyStyles(typography.body, styles.muted)}>{t("profile.gamesEmpty")}</span>
            <Button render={<Link to="/player/game-accounts" onClick={onNavigate} />} role="link">
              <PlusIcon aria-hidden="true" />
              {t("profile.addAccount")}
            </Button>
          </div>
        ) : (
          <ul {...applyStyles(styles.list)}>
            {accounts.items.map((account) => (
              <GameAccountRow account={account} key={account.id} />
            ))}
          </ul>
        )}
      </section>
      <Link
        to="/player/statistics"
        onClick={onNavigate}
        aria-label={t("profile.statistics")}
        {...applyStyles(styles.link, styles.statistics)}
      >
        <img src={statsImage} alt="" data-outline="none" {...applyStyles(styles.shirt)} />
        <div {...applyStyles(styles.copy)}>
          <strong {...applyStyles(styles.statTitle)}>{t("player.statistics.title")}</strong>
          <Caption as="span">{t("profile.statsHint")}</Caption>
        </div>
        <CaretRightIcon aria-hidden="true" size={18} {...applyStyles(styles.chevron)} />
      </Link>
    </div>
  );
}

function GameAccountRow({ account }: { readonly account: PlayerGameAccountDto }) {
  const logo = applyStyles(styles.logo);
  return (
    <li {...applyStyles(styles.row)}>
      <span {...applyStyles(styles.platform)}>
        <PlatformLogo className={logo.className} platform={account.platform} style={logo.style} />
      </span>
      <strong {...applyStyles(typography.body, styles.identifier)}>{account.identifier}</strong>
      <Caption as="span" className={styles.platformLabel}>
        {platformLabel(account.platform)}
      </Caption>
    </li>
  );
}
