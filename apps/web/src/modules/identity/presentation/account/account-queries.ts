import { useRef } from "react";
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AccountDeletionStatusDto } from "@futrob/api-contracts";
import { authSessionListSchema, toAccountSessions, type AccountSession } from "@futrob/sdk";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import type { OnboardingAccount } from "../../server/get-onboarding-bootstrap.functions.ts";
import { DEFAULT_QUERY_STALE_TIME_MS } from "@/shared/presentation/query/create-query-client.ts";
import { identityBrowserClient } from "@/modules/identity/presentation/identity-browser-client.ts";
import type { AccountAuth } from "./account-auth.ts";

export interface AccountSessionsView {
  readonly sessions: readonly AccountSession[];
  readonly email: string | null;
}

/** Sessions on every device, this one first. Fails when Better Auth answers an error. */
export function useAccountSessionsQuery(auth: AccountAuth, enabled = true) {
  return useQuery({
    queryKey: queryKeys.identity.sessions(),
    enabled,
    queryFn: async (): Promise<AccountSessionsView> => {
      const [listed, current] = await Promise.all([auth.listSessions(), auth.getSession()]);
      if (listed.error) throw new Error(listed.error.code ?? "auth.list_sessions_failed");
      const sessions = authSessionListSchema.parse(listed.data ?? []);
      return {
        sessions: toAccountSessions(sessions, current.data?.session.id ?? null),
        email: current.data?.user.email ?? null,
      };
    },
  });
}

/** Revokes one session (by token) or, without a token, every session but this one. */
export function useRevokeSessionMutation(auth: AccountAuth) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (token: string | null) => {
      const result = token ? await auth.revokeSession({ token }) : await auth.revokeOtherSessions();
      if (result.error) throw new Error(result.error.code ?? "auth.revoke_session_failed");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.identity.sessions() }),
  });
}

const deletionKey = queryKeys.identity.accountDeletion();
const gate = { queryKey: deletionKey, exact: true };
const deletionAvailabilityKey = [...deletionKey, "availability"] as const;

/** Both bootstrap and Account can discover a scheduled deletion during a gate read. */
export async function reconcileDeletionRead(
  client: QueryClient,
  status: AccountDeletionStatusDto,
  versionAtStart: number | undefined,
  signal: AbortSignal,
) {
  if (signal.aborted) return;
  const fetchStatus = client.getQueryState(deletionKey)?.fetchStatus;
  const interrupted =
    status.deletion.status === "scheduled" &&
    (fetchStatus === "fetching" || fetchStatus === "paused");
  if (interrupted) {
    // Cancel only the gate. Account's own availability query shares its prefix.
    await client.cancelQueries(gate);
    if (signal.aborted) return;
  }

  const current = client.getQueryState<AccountDeletionStatusDto>(deletionKey);
  const changed = current?.dataUpdateCount !== versionAtStart;
  if (!changed) client.setQueryData(deletionKey, status);

  // Neither arrival order nor cancellation tells us which snapshot was newer.
  // Keep the grace screen until a fresh GET can confirm a possible cancellation.
  if (interrupted || (changed && current?.data?.deletion.status !== status.deletion.status)) {
    void client.invalidateQueries(gate);
  }
}

async function publishDeletionChange(client: QueryClient, status: AccountDeletionStatusDto) {
  // A successful mutation supersedes pending reads, including any confirmation GET.
  const queries = { queryKey: deletionKey };
  await client.cancelQueries(queries);
  client.setQueriesData(queries, status);
}

export function useAccountDeletionQuery(account: OnboardingAccount | null) {
  const client = useQueryClient();
  // Query initialData survives resetQueries() across identities. Consume a matching
  // snapshot only on a cold read, so a reset, retry or invalidation always goes online.
  const firstRead = useRef(client.getQueryState(deletionKey) ? null : account);
  return useQuery({
    queryKey: deletionKey,
    queryFn: async () => {
      const snapshot = firstRead.current;
      firstRead.current = null;
      if (snapshot && snapshot === account) {
        const age = Date.now() - snapshot.checkedAt;
        if (age >= 0 && age < DEFAULT_QUERY_STALE_TIME_MS) return snapshot.status;
      }
      return identityBrowserClient.getAccountDeletion();
    },
  });
}

/** A failed availability refresh belongs in Account. Sharing the gate's error would unmount it. */
export function useDeletionAvailabilityQuery(enabled: boolean) {
  const client = useQueryClient();
  return useQuery({
    queryKey: deletionAvailabilityKey,
    enabled,
    // Reuse a fresh bootstrap read without extending its lifetime.
    initialData: () => client.getQueryData<AccountDeletionStatusDto>(deletionKey),
    initialDataUpdatedAt: () => client.getQueryState(deletionKey)?.dataUpdatedAt,
    queryFn: async ({ signal }) => {
      const version = client.getQueryState(deletionKey)?.dataUpdateCount;
      const status = await identityBrowserClient.getAccountDeletion();
      if (status.deletion.status === "scheduled") {
        await reconcileDeletionRead(client, status, version, signal);
      }
      return status;
    },
  });
}

export function useRequestAccountDeletionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => identityBrowserClient.requestAccountDeletion({ password }),
    onSuccess: (status) => publishDeletionChange(queryClient, status),
    // A 409 means new blockers: reload them so the section lists what to resolve.
    onError: () => queryClient.invalidateQueries({ queryKey: deletionAvailabilityKey }),
  });
}

export function useCancelAccountDeletionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => identityBrowserClient.cancelAccountDeletion(),
    onSuccess: (status) => publishDeletionChange(queryClient, status),
  });
}
