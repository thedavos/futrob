import { useId, useState } from "react";
import { ImageIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import type { GetPublicStandingsResponse, PublicStandingTableDto } from "@futrob/api-contracts";
import { AdaptiveDialog, AdaptiveDialogTrigger, AdaptiveDialogContent, Button } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { PortalRead, PortalRef } from "./public-portal-model.ts";
import { ShareMessage, SharePanel } from "./result-share-panel.tsx";
import { GraphicPanel } from "./result-share-dialog.tsx";
import { standingsText } from "./result-summary.ts";
import { type GraphicProps, useShareFormat } from "./use-result-graphic.ts";
import { styles } from "./result-share-dialog.styles.ts";

export type ReadStandings = (
  signal: AbortSignal,
) => Promise<PortalRead<GetPublicStandingsResponse>>;
type Props = {
  readonly portalRef: PortalRef;
  readonly readStandings: ReadStandings;
  readonly table: PublicStandingTableDto;
  readonly graphic: NonNullable<PublicStandingTableDto["graphic"]>;
  readonly updatedAt: string;
  readonly initialFormat: GraphicProps["format"];
  readonly checking: boolean;
  readonly onWithdrawn: () => void;
};

export function StandingsPosterButton(props: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (props.checking && !open) return null;
  return (
    <AdaptiveDialog open={open} onOpenChange={setOpen}>
      <AdaptiveDialogTrigger render={<Button variant="outline" className={styles.action} />}>
        <ImageIcon aria-hidden="true" />
        {t("portal.resultShare.singleImage")}
      </AdaptiveDialogTrigger>
      <AdaptiveDialogContent className={styles.shareDialog} closeLabel={t("common.close")}>
        {open && <StandingsPoster {...props} />}
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function StandingsPoster({
  portalRef,
  readStandings,
  table,
  graphic,
  updatedAt,
  initialFormat,
  checking,
  onWithdrawn,
}: Props) {
  const { t, locale } = useI18n();
  const options = useShareFormat(initialFormat);
  const { format } = options;
  const { ref, versions, url, competitionName } = graphic;
  const title = t("portal.standingsShare.fullTable");
  const id = useId();
  // Reuse images only within this dialog. Recheck on return even if points did not change.
  const badges = useQuery({
    queryKey: ["standings-crests", id, portalRef, ref, versions, updatedAt],
    staleTime: 0,
    gcTime: 0,
    retry: false,
    networkMode: "always",
    queryFn: async ({ signal }) => {
      const { readStandingsCrests } = await import("./standings-crests.ts");
      const images = await readStandingsCrests(portalRef, table, signal);
      signal.throwIfAborted();
      if (!images) onWithdrawn();
      return images;
    },
  });
  const crests = badges.data;
  const query = useQuery({
    queryKey: [
      "standings-poster",
      id,
      portalRef,
      ref,
      versions,
      updatedAt,
      badges.dataUpdatedAt,
      locale,
      format,
    ],
    enabled: !!crests && !badges.isFetching,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    networkMode: "always",
    queryFn: async ({ signal }) => {
      const read = await readStandings(signal);
      signal.throwIfAborted();
      if (read.status === "error") throw new Error("Standings unavailable");
      const current = read.status === "ready" ? read.data.standings : undefined;
      const group = current?.tables.find((item) => item.graphic?.ref === ref);
      const latest = group?.graphic;
      // Confirm every page of this group, including those never opened in the picker.
      if (
        !group ||
        !latest ||
        current?.updatedAt !== updatedAt ||
        latest.url !== url ||
        latest.competitionName !== competitionName ||
        group.groupLabel !== table.groupLabel ||
        group.stageKind !== table.stageKind ||
        group.rows.length !== table.rows.length ||
        group.rows.some(
          (row, i) =>
            row.teamRef !== table.rows[i]?.teamRef || row.teamName !== table.rows[i]?.teamName,
        ) ||
        latest.versions.length !== versions.length ||
        latest.versions.some((v, i) => v !== versions[i])
      ) {
        onWithdrawn();
        throw new Error("Standings changed");
      }
      const { renderStandingsPoster } = await import("./standings-poster.ts");
      signal.throwIfAborted();
      return renderStandingsPoster(
        { table: group, crests: crests!, competitionName, url, updatedAt, format, t },
        signal,
      );
    },
  });
  if (checking || badges.isFetching || !crests || badges.isError)
    return (
      <SharePanel
        title={title}
        message={
          <ShareMessage
            loading={checking || !badges.isError}
            retry={badges.isError ? () => void badges.refetch() : undefined}
          />
        }
      />
    );
  const result = {
    ...table,
    competitionName,
    url,
    updatedAt,
    version: versions.join("-"),
  };
  return (
    <GraphicPanel
      {...options}
      title={title}
      topic="standingsShare"
      query={query}
      result={result}
      {...standingsText(result, t)}
      name={`futrob-${ref}-${locale}-${format}-full.png`}
    />
  );
}
