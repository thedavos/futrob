import { useCallback } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useExternalSync } from "@futrob/ui/hooks/use-external-sync";

/**
 * Reads the mounted queries under `queryKey` again when the screen regains focus or the app comes
 * back to the foreground, only if they are stale by then: React Native has no window focus, and a
 * retained screen does not remount. Pass a memoized key.
 */
export function useRefreshStaleOnReturn(queryKey: QueryKey): void {
  const client = useQueryClient();
  const refresh = useCallback(() => {
    // Observers learn that data went stale from a timer, and timers stop in the background.
    for (const query of client.getQueryCache().findAll({ queryKey, type: "active" })) {
      for (const observer of query.observers) observer.updateResult();
    }
    void client.refetchQueries({ queryKey, type: "active", stale: true }, { cancelRefetch: false });
  }, [client, queryKey]);
  useFocusEffect(refresh);
  useExternalSync(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, [refresh]);
}
