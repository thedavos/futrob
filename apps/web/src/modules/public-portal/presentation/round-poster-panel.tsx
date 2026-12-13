import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ShareMessage, SharePanel } from "./result-share-panel.tsx";
import { GraphicPanel } from "./result-share-dialog.tsx";
import type { RoundSource } from "./round-share-button.tsx";
import { useShareFormat } from "./use-result-graphic.ts";

type PosterProps = {
  readonly source: RoundSource;
  readonly timeZone: string;
  readonly text: string;
  readonly url: string;
  readonly checking: boolean;
  readonly calendarUpdatedAt: number;
  readonly onWithdrawn: () => void;
};

export function RoundPoster(props: PosterProps) {
  const { t } = useI18n();
  const options = useShareFormat();
  // A fresh calendar check (including on return from the share sheet) discards
  // the previous asset set, even if the fixture refs and scores have not changed.
  if (props.checking)
    return (
      <SharePanel title={t("portal.roundShare.posterTitle")} message={<ShareMessage loading />} />
    );
  return <CheckedRoundPoster key={props.calendarUpdatedAt} {...props} options={options} />;
}

function CheckedRoundPoster({
  source,
  timeZone,
  text,
  url,
  onWithdrawn,
  options,
}: PosterProps & { readonly options: ReturnType<typeof useShareFormat> }) {
  const { t, locale } = useI18n();
  const { format } = options;
  const { round, sharing, matches } = source;
  const { competitionName } = sharing;
  const id = useId();
  const assets = useQuery({
    queryKey: ["round-crests", id, matches.portalRef, round, competitionName, timeZone],
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      if (round.entries[0]?.status === "scheduled" && !matches.readFixture) return [];
      const { readRoundCrests } = await import("./round-crests.ts");
      const crests = await readRoundCrests(source, timeZone, signal);
      signal.throwIfAborted();
      if (!crests) onWithdrawn();
      return crests;
    },
  });
  const crests = assets.data;
  const query = useQuery({
    queryKey: [
      "round-poster",
      id,
      matches.portalRef,
      round,
      competitionName,
      timeZone,
      url,
      locale,
      format,
    ],
    enabled: !!crests && !assets.isFetching,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const { renderRoundPoster } = await import("./round-poster.ts");
      signal.throwIfAborted();
      return renderRoundPoster(
        { crests: crests!, round, competitionName, timeZone, url, format, t },
        signal,
      );
    },
  });
  if (!crests || assets.isFetching || assets.isError)
    return (
      <SharePanel
        title={t("portal.roundShare.posterTitle")}
        message={
          <ShareMessage
            loading={!assets.isError}
            retry={assets.isError ? () => void assets.refetch() : undefined}
          />
        }
      />
    );
  return (
    <GraphicPanel
      {...options}
      topic="roundShare"
      query={query}
      result={{ version: text, competitionName, url }}
      summary={text}
      caption={text + "\n\n" + url}
      name={`futrob-round-${round.roundNumber}-${locale}-${format}.png`}
    />
  );
}
