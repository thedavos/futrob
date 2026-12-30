import { useRouter } from "expo-router";
import { nativeRoute } from "@/modules/identity/native-route";

/** Back to the previous screen, or to `fallbackHref` when a deep link opened this one. */
export function useGoBack(fallbackHref: string): () => void {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace(nativeRoute(fallbackHref));
  };
}
