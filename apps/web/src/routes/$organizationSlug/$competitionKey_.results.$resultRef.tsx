import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { ResultGraphicPreview } from "@/modules/public-portal/presentation/result-graphic-preview.tsx";
import { publicResultRefSchema } from "@futrob/api-contracts";
import { parsePortalRef } from "@/modules/public-portal/presentation/public-portal-model.ts";
import { sectionData } from "@/modules/public-portal/presentation/public-portal-route.tsx";
import {
  PortalResultError,
  PortalResultLoading,
  PortalResultUnavailable,
  PortalResultView,
} from "@/modules/public-portal/presentation/public-portal-result.tsx";
import { getPublicPortalResult } from "@/modules/public-portal/server/public-portal.functions.ts";
import { NOINDEX_META } from "@/shared/infrastructure/seo/crawl-policy.ts";
import { portalResultHead } from "@/modules/public-portal/presentation/public-portal-meta.ts";
import { rootLocaleFromMatches } from "@/shared/presentation/i18n/localized-head.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";

// The ordinary competition layout accepts unlisted links. Never load it for a shared result.
export const Route = createFileRoute("/$organizationSlug/$competitionKey_/results/$resultRef")({
  validateSearch: (search): { preview?: "feed" | "story" } =>
    search.preview === "feed" || search.preview === "story" ? { preview: search.preview } : {},
  preload: false,
  staleTime: 0,
  gcTime: 0,
  headers: () => ({ "Cache-Control": "no-store" }),
  loader: async ({ params }) => {
    const ref = parsePortalRef(params);
    const resultRef = publicResultRefSchema.safeParse(params.resultRef);
    if (!ref || !resultRef.success) throw notFound();
    const data = sectionData(
      await getPublicPortalResult({ data: { ...ref, resultRef: resultRef.data } }),
    );
    return { ref, ...data };
  },
  head: ({ loaderData, match, matches }) => {
    const locale = rootLocaleFromMatches(matches);
    const t = createTranslator(locale);
    // The router can retain the last successful payload when revalidation fails.
    if (match.status !== "success" || !loaderData)
      return { meta: [{ title: `${t("portal.resultShare.unavailable")} | Futrob` }, NOINDEX_META] };
    return portalResultHead(loaderData, locale, t);
  },
  component: ResultPage,
  pendingComponent: PortalResultLoading,
  notFoundComponent: PortalResultUnavailable,
  errorComponent: PortalResultError,
});

function ResultPage() {
  const router = useRouter();
  const { ref, result, socialPreview } = Route.useLoaderData();
  const { preview } = Route.useSearch();
  if (preview) return <ResultGraphicPreview portalRef={ref} result={result} format={preview} />;
  async function readResult(resultRef: string, signal: AbortSignal) {
    const read = await getPublicPortalResult({ data: { ...ref, resultRef }, signal });
    // Keep the score and the page metadata current if opening the dialog finds a change.
    const changed =
      read.status === "not_found" ||
      (read.status === "ready" &&
        (read.data.result.version !== result.version || !read.data.socialPreview));
    if (changed && !signal.aborted)
      void router.invalidate({ filter: (match) => match.routeId === Route.id });
    return read;
  }
  return (
    <PortalResultView
      result={result}
      portalRef={ref}
      readResult={socialPreview ? readResult : undefined}
    />
  );
}
