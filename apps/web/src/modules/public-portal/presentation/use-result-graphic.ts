import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  GetPublicPortraitGraphicQuery,
  PublicStandingTableDto,
  GetPublicResultResponse,
  GetPublicFixtureResponse,
  GetPublicCoverResponse,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { PortalRef } from "./public-portal-model.ts";
export type StandingsPage = Pick<PublicStandingTableDto, "groupLabel" | "stageKind" | "rows"> & {
  readonly ref: string;
  readonly competitionName: string;
  readonly version: string;
  readonly url: string;
  readonly updatedAt: string;
  readonly page: number;
};
export type GraphicProps = {
  readonly portalRef: PortalRef;
  readonly result:
    | GetPublicResultResponse["result"]
    | GetPublicFixtureResponse["fixture"]
    | NonNullable<GetPublicCoverResponse["championGraphic"]>
    | StandingsPage;
  readonly format: GetPublicPortraitGraphicQuery["format"];
};

export function graphicUnavailable(error: Error | null) {
  return error instanceof FutrobApiError && [401, 403, 404].includes(error.status);
}

export function graphicErrorText(error: Error | null, t: Translator) {
  return error instanceof FutrobApiError && error.status === 429
    ? t("portal.resultShare.limited", { seconds: error.retryAfterSeconds })
    : t("portal.resultShare.error");
}

/** The same failure copy for every ZIP, keeping the server's Retry-After. */
export function archiveErrorText(error: Error | null, t: Translator) {
  return error instanceof FutrobApiError && error.status === 429
    ? t("portal.standingsShare.zipLimited", { seconds: error.retryAfterSeconds })
    : t("portal.standingsShare.zipError");
}

export function useShareFormat(initial: GraphicProps["format"] = "feed") {
  const [format, onFormatChange] = useState(initial);
  return { format, onFormatChange };
}

export function useResultGraphic({ portalRef, result, format }: GraphicProps) {
  const { locale } = useI18n();
  const fixture = "scheduledStartAt" in result;
  return useQuery({
    queryKey: [
      "champion" in result
        ? "public-champion-graphic"
        : "page" in result
          ? "public-standings-graphic"
          : fixture
            ? "public-fixture-graphic"
            : "public-result-graphic",
      portalRef,
      result.ref,
      result.version,
      locale,
      format,
    ],
    queryFn: ({ signal }) => {
      const api = browserSdkClient().publicPortal;
      const query = { format, locale, v: result.version };
      if ("champion" in result)
        return api.getChampionGraphic(portalRef, result.ref, query, { signal });
      if ("page" in result)
        return api.getStandingsGraphic(portalRef, result.ref, query, { signal });
      return fixture
        ? api.getFixtureGraphic(portalRef, result.ref, query, { signal })
        : api.getResultGraphic(portalRef, result.ref, query, { signal });
    },
    enabled: !import.meta.env.SSR,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
}
