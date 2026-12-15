import { AppState, type AppStateStatus } from "react-native";
import { vi } from "vite-plus/test";

export function mockAppState() {
  let current: AppStateStatus = "active";
  vi.spyOn(AppState, "currentState", "get").mockImplementation(() => current);
  const appStateListeners = new Set<(state: AppStateStatus) => void>();
  const appStateChanged = (state: AppStateStatus) => {
    current = state;
    for (const listener of [...appStateListeners]) listener(state);
  };
  vi.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    appStateListeners.add(listener);
    return {
      remove: () => {
        appStateListeners.delete(listener);
      },
    };
  });
  return appStateChanged;
}
