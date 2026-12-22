import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EmailPreferencesDto, UnsubscribeEmailResponse } from "@futrob/api-contracts";
import { beginOptimisticQueryPatch } from "@/shared/presentation/query/patch-query-data.ts";
import { SEMI_STATIC_STALE_TIME_MS } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

export function useEmailPreferencesQuery() {
  return useQuery({
    queryKey: queryKeys.notifications.emailPreferences(),
    queryFn: ({ signal }) => browserSdkClient().email.getPreferences({ signal }),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
  });
}

/** Every write of the email preference (including a language change) runs under this key. */
export const EMAIL_PREFERENCES_WRITE_KEY = [
  ...queryKeys.notifications.emailPreferences(),
  "write",
] as const;

export function useSaveEmailPreferencesMutation() {
  const queryClient = useQueryClient();
  const emailKey = queryKeys.notifications.emailPreferences();
  return useMutation({
    mutationKey: EMAIL_PREFERENCES_WRITE_KEY,
    mutationFn: (input: EmailPreferencesDto) => browserSdkClient().email.savePreferences(input),
    onMutate: (input) => {
      const snapshot = queryClient.getQueryData<EmailPreferencesDto>(emailKey);
      const changedLocale = !snapshot || input.locale !== snapshot.locale;
      const changedNotices = !snapshot || input.nonCriticalEmail !== snapshot.nonCriticalEmail;
      return beginOptimisticQueryPatch<EmailPreferencesDto>(queryClient, emailKey, (current) => {
        const next: EmailPreferencesDto = { ...current };
        if (changedLocale) next.locale = input.locale;
        if (changedNotices) next.nonCriticalEmail = input.nonCriticalEmail;
        return next;
      });
    },
    onError: (_error, _input, context) => {
      context?.rollback();
    },
    onSuccess: (data, _input, context) => {
      if (context) {
        context.commit(data);
      } else {
        queryClient.setQueryData(emailKey, data);
      }
    },
  });
}

export function useUnsubscribeEmailMutation(
  unsubscribe: (token: string) => Promise<UnsubscribeEmailResponse> = (token) =>
    browserSdkClient().email.unsubscribe(token),
) {
  const queryClient = useQueryClient();
  return useMutation({
    // Let a failed request surface immediately. Never queue an opt-out for reconnect.
    networkMode: "always",
    mutationFn: (token: string) => unsubscribe(token),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications.emailPreferences() }),
  });
}
