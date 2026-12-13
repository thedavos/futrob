import { useId, useMemo, useRef, useState } from "react";
import {
  CopyIcon,
  DownloadSimpleIcon,
  FileZipIcon,
  ImagesIcon,
  ShareNetworkIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import type { PublicStandingTableDto } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogClose,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
  applyStyles,
  Button,
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
  Text,
  useCopyToClipboard,
  useObjectUrl,
} from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { PortalRef } from "./public-portal-model.ts";
import { ManualCaption } from "./result-share-panel.tsx";
import type { ArchivePreview } from "./share-image-viewer.tsx";
import type { GraphicProps } from "./use-result-graphic.ts";
import type { createPngZip } from "./png-zip.ts";
import { imageShareHint, prepareImageShare, shareData } from "./web-share.ts";
import { styles } from "./result-share-dialog.styles.ts";

type ArchiveProps = ArchivePreview & {
  readonly portalRef: PortalRef;
  readonly graphic: NonNullable<PublicStandingTableDto["graphic"]>;
  readonly groupLabel: PublicStandingTableDto["groupLabel"];
  readonly format: GraphicProps["format"];
  readonly page: number;
  readonly summary: string;
  readonly getCaption: () => string;
  readonly onWithdrawn: () => void;
};

export function StandingsArchive(props: ArchiveProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (props.checking && !open) return null;
  const label = t(
    props.supportsFiles ? "portal.standingsShare.allPages" : "portal.standingsShare.prepareZip",
  );
  const Icon = props.supportsFiles ? ImagesIcon : FileZipIcon;
  return (
    <AdaptiveDialog open={open} onOpenChange={setOpen}>
      <AdaptiveDialogTrigger
        render={<Button variant="outline" className={styles.action} />}
        aria-label={label}
        title={label}
      >
        <Icon aria-hidden="true" />
        {t(props.supportsFiles ? "portal.standingsShare.all" : "portal.standingsShare.allZip")}
      </AdaptiveDialogTrigger>
      <AdaptiveDialogContent closeLabel={t("common.close")}>
        {open && <ArchiveContent {...props} />}
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function ArchiveContent({
  portalRef,
  graphic,
  groupLabel,
  format,
  page,
  preview,
  checking,
  summary,
  getCaption,
  onWithdrawn,
}: ArchiveProps) {
  const { t, locale } = useI18n();
  const { ref, versions } = graphic;
  const id = useId();
  const [completed, setCompleted] = useState(0);
  const partial = useRef<ReturnType<typeof createPngZip> | null>(null);
  const query = useQuery({
    queryKey: ["standings-zip", portalRef, ref, versions, format, locale, id],
    retry: false,
    networkMode: "always",
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const { createPngZip } = await import("./png-zip.ts");
      signal.throwIfAborted();
      const archive = (partial.current ??= createPngZip(`futrob-${ref}-${locale}-${format}`));
      const api = browserSdkClient().publicPortal;
      // A change to any row invalidates every page version. Keep the completed
      // prefix for manual retries only within this open dialog.
      while (archive.count < versions.length) {
        const index = archive.count;
        const version = versions[index]!;
        let bytes = preview;
        if (index !== page) {
          try {
            bytes = await api.getStandingsGraphic(
              portalRef,
              ref,
              { format, locale, v: version },
              { signal },
            );
          } catch (error) {
            if (
              !signal.aborted &&
              error instanceof FutrobApiError &&
              [401, 403, 404].includes(error.status)
            ) {
              onWithdrawn();
            }
            throw error;
          }
        }
        signal.throwIfAborted();
        archive.append(bytes);
        setCompleted(archive.count);
      }
      return archive.finish();
    },
  });
  const file = query.data?.zip ?? null;
  const { copyToClipboard } = useCopyToClipboard({ timeout: 0 });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string } | { manual: string } | null>(null);
  const payload = useMemo(() => {
    if (!query.data) return null;
    const data = {
      files: query.data.files,
      title: graphic.competitionName,
      text: summary,
      url: graphic.url,
    };
    return prepareImageShare(data);
  }, [query.data, graphic.competitionName, graphic.url, summary]);
  async function share() {
    if (!payload || busy || checking) return;
    setBusy(true);
    setNotice(null);
    const outcome = await shareData(payload);
    if (outcome)
      setNotice({
        message: t(
          outcome === "cancelled"
            ? "portal.resultShare.cancelled"
            : "portal.standingsShare.shareFailed",
        ),
      });
    setBusy(false);
  }
  async function copyTable() {
    if (!file || checking || busy) return;
    setBusy(true);
    setNotice(null);
    const caption = getCaption();
    const copied = await copyToClipboard(caption);
    setNotice(copied ? { message: t("portal.standingsShare.tableCopied") } : { manual: caption });
    setBusy(false);
  }
  const url = useObjectUrl(file);
  const ready = !checking && url && file;
  const limit =
    query.error instanceof FutrobApiError && query.error.status === 429 ? query.error : null;
  const title = t("portal.standingsShare.fullTable");
  return (
    <>
      <AdaptiveDialogHeader>
        <AdaptiveDialogTitle>
          {groupLabel ? title + " · " + t("standings.group.title", { label: groupLabel }) : title}
        </AdaptiveDialogTitle>
        <AdaptiveDialogDescription>
          {t("portal.standingsShare.zipDetails", {
            count: versions.length,
            format: t(`portal.resultShare.${format}`),
          })}
        </AdaptiveDialogDescription>
      </AdaptiveDialogHeader>
      <AdaptiveDialogBody>
        <Progress value={completed} max={versions.length}>
          <ProgressLabel aria-live="polite">
            {t(
              checking
                ? "portal.standingsShare.checking"
                : payload
                  ? (imageShareHint(payload) ?? "portal.standingsShare.imagesReady")
                  : file
                    ? "portal.standingsShare.zipReady"
                    : "portal.standingsShare.preparingZip",
            )}
          </ProgressLabel>
          <ProgressValue>{() => `${completed} / ${versions.length}`}</ProgressValue>
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
        {!checking && notice && (
          <div {...applyStyles(styles.archiveNotice)}>
            {"manual" in notice ? (
              <ManualCaption caption={notice.manual} />
            ) : (
              <div role="status">
                <Text>{notice.message}</Text>
              </div>
            )}
          </div>
        )}
        {!checking && query.isError && (
          <div role="alert" {...applyStyles(styles.archiveNotice)}>
            <Text>
              {limit
                ? t("portal.standingsShare.zipLimited", { seconds: limit.retryAfterSeconds })
                : t("portal.standingsShare.zipError")}
            </Text>
          </div>
        )}
      </AdaptiveDialogBody>
      <AdaptiveDialogFooter className={ready ? styles.actions : undefined}>
        {ready ? (
          <>
            {payload && (
              <Button
                className={[styles.action, styles.share]}
                disabled={busy}
                focusableWhenDisabled
                onClick={share}
              >
                <ShareNetworkIcon aria-hidden="true" />
                {t("portal.standingsShare.shareImages")}
              </Button>
            )}
            <Button
              variant={payload ? "outline" : "default"}
              className={styles.action}
              nativeButton={false}
              render={<a href={url} download={file.name} />}
            >
              <DownloadSimpleIcon aria-hidden="true" />
              {t("portal.standingsShare.downloadZip")}
            </Button>
            <Button
              variant="outline"
              className={styles.action}
              disabled={busy}
              focusableWhenDisabled
              onClick={copyTable}
            >
              <CopyIcon aria-hidden="true" />
              {t("portal.standingsShare.copyTable")}
            </Button>
          </>
        ) : (
          <>
            <AdaptiveDialogClose render={<Button className={styles.action} variant="outline" />}>
              {t("common.cancel")}
            </AdaptiveDialogClose>
            {!checking && query.isError && (
              <Button className={styles.action} onClick={() => void query.refetch()}>
                {t("portal.standingsShare.resumeZip")}
              </Button>
            )}
          </>
        )}
      </AdaptiveDialogFooter>
    </>
  );
}
