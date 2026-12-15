import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useIsFocused } from "expo-router";

function subscribeToAppState(notify: () => void) {
  const subscription = AppState.addEventListener("change", notify);
  return () => subscription.remove();
}

/** A retained route can regain focus without remounting, and foregrounding
 * the app need not change the currently focused route. */
export function useActiveScreen() {
  const focused = useIsFocused();
  const active = useSyncExternalStore(
    subscribeToAppState,
    () => AppState.currentState === "active",
  );
  return focused && active;
}
