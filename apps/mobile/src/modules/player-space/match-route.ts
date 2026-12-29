import { nativeRoute } from "@/modules/identity/native-route";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
export function matchRoute({ match }: PlayerRecentProviderMatchDto) {
  return nativeRoute(
    `/player/matches/${encodeURIComponent(match.provider.key)}/${encodeURIComponent(match.provider.externalMatchId)}`,
  );
}
