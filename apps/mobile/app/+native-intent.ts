import { playerRoute } from "@/modules/navigation/player-route";

/** Expo passes both absolute universal links and relative paths. Leave auth links intact. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    // Reject malformed escapes before Expo Router parses the query. Keep valid links encoded.
    decodeURIComponent(path);
    const url = new URL(path, "https://futrob.local");
    const pathname =
      url.protocol === "futrob:" && url.hostname ? "/" + url.hostname + url.pathname : url.pathname;
    const route = playerRoute(pathname);
    return route === pathname ? path : route;
  } catch {
    return "/player";
  }
}
