import { AppState } from "react-native";
import { useExternalSync } from "@futrob/ui/hooks/use-external-sync";

/** Runs `onForeground` each time the app becomes active. Pass a memoized callback. */
export function useOnForeground(onForeground: () => void): void {
  useExternalSync(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") onForeground();
    });
    return () => subscription.remove();
  }, [onForeground]);
}
