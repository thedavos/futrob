import { useCallback, useSyncExternalStore } from "react";
import {
  getInvitationLinkAccept,
  subscribeInvitationLinkAccept,
  type InvitationLinkAcceptOutcome,
  type InvitationLinkAcceptState,
} from "./invitation-link-accept";

export function useInvitationLinkAccept(
  token: string,
  onReady?: (outcome: InvitationLinkAcceptOutcome) => void,
): InvitationLinkAcceptState {
  const subscribe = useCallback(
    (onChange: () => void) => subscribeInvitationLinkAccept(token, onChange, onReady),
    [token, onReady],
  );
  return useSyncExternalStore(
    subscribe,
    () => getInvitationLinkAccept(token),
    () => getInvitationLinkAccept(token),
  );
}
