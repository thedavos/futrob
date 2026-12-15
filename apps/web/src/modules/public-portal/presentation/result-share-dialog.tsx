import { useCallback, useMemo, useRef, useState } from "react";
import { ShareNetworkIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import type { GetPublicResultResponse, GetPublicFixtureResponse } from "@futrob/api-contracts";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogTrigger,
  applyStyles,
  Button,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  useCopyToClipboard,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { PortalRef, PortalRead } from "./public-portal-model.ts";
import { styles } from "./result-share-dialog.styles.ts";
import {
  selectManualText,
  ShareActions,
  ShareMessage,
  SharePanel,
  type ShareTopic,
} from "./result-share-panel.tsx";
import { ShareImageViewer, type SharePages } from "./share-image-viewer.tsx";
import { imageShareHint, prepareImageShare, shareData } from "./web-share.ts";
import { graphicText } from "./result-summary.ts";
import { sharedStyles } from "./public-portal-shared.styles.ts";
import {
  graphicUnavailable,
  graphicErrorText,
  useResultGraphic,
  useShareFormat,
  type GraphicProps,
} from "./use-result-graphic.ts";

type ReadShare<T> = (ref: string, signal: AbortSignal) => Promise<PortalRead<T>>;
export interface ResultSharing {
  readonly portalRef: PortalRef;
  readonly readResult: ReadShare<GetPublicResultResponse>;
}
export interface FixtureSharing {
  readonly portalRef: PortalRef;
  readonly readFixture: ReadShare<GetPublicFixtureResponse>;
}
type ShareRef =
  | (ResultSharing & { readonly resultRef: string })
  | (FixtureSharing & { readonly fixtureRef: string });

export function MatchShareButton({
  matchup,
  iconOnly = false,
  variant = "outline",
  ...ref
}: ShareRef & {
  readonly matchup: string;
  readonly iconOnly?: boolean;
  readonly variant?: "default" | "outline";
}) {
  const { t } = useI18n();
  const title = t("fixtureRef" in ref ? "portal.fixtureShare.title" : "portal.resultShare.title");
  const accessibleName = title + " · " + matchup;
  return (
    <AdaptiveDialog>
      {iconOnly ? (
        <Tooltip>
          <AdaptiveDialogTrigger
            aria-label={accessibleName}
            render={
              <TooltipTrigger
                render={<Button size="icon" variant="ghost" className={styles.matchTrigger} />}
              />
            }
          >
            <span {...applyStyles(styles.matchIcon)}>
              <ShareNetworkIcon size="1em" aria-hidden="true" />
            </span>
          </AdaptiveDialogTrigger>
          <TooltipContent>{title}</TooltipContent>
        </Tooltip>
      ) : (
        <AdaptiveDialogTrigger
          render={<Button variant={variant} className={sharedStyles.wrapLabel} />}
          aria-label={accessibleName}
        >
          <ShareNetworkIcon aria-hidden="true" />
          {title}
        </AdaptiveDialogTrigger>
      )}
      <AdaptiveDialogContent className={styles.shareDialog} closeLabel={t("common.close")}>
        <ShareMatch {...ref} />
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

// Re-read the current public projection on open, and revalidate an open fixture at kickoff.
function ShareMatch(ref: ShareRef) {
  const { locale, t } = useI18n();
  const { portalRef } = ref;
  const fixture = "fixtureRef" in ref;
  const formatOptions = useShareFormat();
  const query = useQuery({
    queryKey: fixture
      ? ["share-fixture", portalRef, ref.fixtureRef]
      : ["share-result", portalRef, ref.resultRef],
    queryFn: async ({ signal }) =>
      fixture ? ref.readFixture(ref.fixtureRef, signal) : ref.readResult(ref.resultRef, signal),
    refetchInterval: ({ state }) => {
      const read = state.data;
      if (read?.status !== "ready" || !("fixture" in read.data)) return false;
      const remaining = Date.parse(read.data.fixture.scheduledStartAt) - Date.now();
      return remaining > 0 ? Math.min(remaining, 2147483647) : false;
    },
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const loading = query.isPending || query.isFetching;
  if (loading || query.isError || query.data?.status !== "ready") {
    const unavailable = query.data?.status === "not_found";
    return (
      <SharePanel
        title={t(fixture ? "portal.fixtureShare.title" : "portal.resultShare.title")}
        message={
          <ShareMessage
            unavailableText={t(
              fixture ? "portal.fixtureShare.unavailable" : "portal.resultShare.unavailable",
            )}
            loading={loading}
            retry={unavailable ? undefined : () => void query.refetch()}
          />
        }
      />
    );
  }
  const data = query.data.data;
  // A result can still be readable after the graphics switch is turned off.
  if ("result" in data && !data.socialPreview)
    return (
      <SharePanel
        title={t("portal.resultShare.title")}
        message={<ShareMessage unavailableText={t("portal.resultShare.graphicUnavailable")} />}
      />
    );
  const result = "fixture" in data ? data.fixture : data.result;
  return (
    <ShareGraphic
      key={[result.ref, result.version, locale].join(":")}
      portalRef={portalRef}
      result={result}
      {...formatOptions}
    />
  );
}

function preparePng(blob: Blob | null, name: string, title: string, text: string, url: string) {
  if (!blob || !navigator.share) return null;
  try {
    const file = new File([blob], name, { type: blob.type });
    return prepareImageShare({ files: [file], title, text, url });
  } catch {
    return null;
  }
}

function canCopyPng() {
  if (!navigator.clipboard?.write || !globalThis.ClipboardItem) return false;
  return ClipboardItem.supports?.("image/png") ?? true;
}

type Notice =
  | "hint"
  | "cancelled"
  | "shareFailed"
  | "manual"
  | "copied"
  | "imageCopied"
  | "imageCopyFailed"
  | "captionCopied"
  | "manualCaption"
  | "downloadFailed";

export function ShareGraphic({
  pages,
  onFormatChange,
  ...props
}: GraphicProps &
  ReturnType<typeof useShareFormat> & {
    readonly pages?: SharePages | undefined;
  }) {
  const { t, locale } = useI18n();
  const { result, format } = props;
  const query = useResultGraphic(props);
  const fixture = "scheduledStartAt" in result;
  const standings = "page" in result;
  const champion = "champion" in result;
  const topic = champion
    ? "championShare"
    : standings
      ? "standingsShare"
      : fixture
        ? "fixtureShare"
        : "resultShare";
  const { summary, caption } = graphicText(result, t);
  return (
    <GraphicPanel
      query={query}
      format={format}
      onFormatChange={onFormatChange}
      pages={pages}
      topic={topic}
      result={result}
      summary={summary}
      caption={caption}
      name={`futrob-${result.ref}-${locale}-${format}${"page" in result ? "-" + result.page : ""}.png`}
    />
  );
}

// Keep previews, file sharing and fallback actions identical for API and local PNGs.
export function GraphicPanel({
  title,
  query,
  format,
  onFormatChange,
  pages,
  topic,
  result,
  summary,
  caption,
  name,
}: ReturnType<typeof useShareFormat> & {
  readonly title?: string;
  readonly query: ReturnType<typeof useResultGraphic>;
  readonly pages?: SharePages | undefined;
  readonly topic: ShareTopic;
  readonly result: Pick<GraphicProps["result"], "version" | "competitionName" | "url">;
  readonly summary: string;
  readonly caption: string;
  readonly name: string;
}) {
  const { t, locale } = useI18n();
  const { copyToClipboard } = useCopyToClipboard({ timeout: 0 });
  // A clipboard or share prompt may finish after the user switches exports.
  const selection = useMemo(
    () => ({ version: result.version, locale, format }),
    [result.version, locale, format],
  );
  const [feedbackState, setFeedback] = useState<{ selection: typeof selection; notice: Notice }>();
  const notice = feedbackState?.selection === selection ? feedbackState.notice : "hint";
  const setNotice = (value: Notice) => setFeedback({ selection, notice: value });
  // A repeated clipboard denial must select the existing field again. Keep the
  // ref stable on unrelated renders so the reader can adjust their selection.
  const manualFieldRef = useCallback(
    (field: HTMLInputElement | HTMLTextAreaElement | null) => {
      if (feedbackState?.selection === selection) selectManualText(field);
    },
    [feedbackState, selection],
  );
  const [busy, setBusy] = useState(false);
  const bytes = query.isSuccess && !query.isFetching ? query.data : null;
  const blob = useMemo(() => (bytes ? new Blob([bytes], { type: "image/png" }) : null), [bytes]);
  const payload = useMemo(
    () => preparePng(blob, name, result.competitionName, summary, result.url),
    [blob, name, result.competitionName, summary, result.url],
  );
  const urlRef = useRef<string | null>(null);
  const showImage = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image || !blob) return;
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      image.src = url;
      return () => {
        urlRef.current = null;
        URL.revokeObjectURL(url);
      };
    },
    [blob],
  );
  const alt = summary + " · Futrob · " + result.url;
  const feedback = t(
    notice === "hint"
      ? (imageShareHint(payload) ?? `portal.${topic}.hint`)
      : notice === "manual"
        ? `portal.${topic}.manual`
        : `portal.resultShare.${notice}`,
  );
  const denied = graphicUnavailable(query.error);
  async function share() {
    if (!payload || busy) return;
    setBusy(true);
    const outcome = await shareData(payload);
    setNotice(outcome ?? "hint");
    setBusy(false);
  }
  function download() {
    if (!urlRef.current) return;
    const link = document.createElement("a");
    link.download = name;
    link.href = urlRef.current;
    try {
      document.body.append(link);
      link.click();
      setNotice("hint");
    } catch {
      setNotice("downloadFailed");
    } finally {
      link.remove();
    }
  }
  async function copyImage() {
    if (!blob || busy) return;
    setBusy(true);
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setNotice("imageCopied");
    } catch {
      setNotice("imageCopyFailed");
    } finally {
      setBusy(false);
    }
  }
  async function copyCaption() {
    setNotice((await copyToClipboard(caption)) ? "captionCopied" : "manualCaption");
  }
  async function copy() {
    setNotice((await copyToClipboard(result.url)) ? "copied" : "manual");
  }
  const fallback = blob ? null : (
    <ShareMessage
      loading={query.isPending || query.isFetching}
      errorText={graphicErrorText(query.error, t)}
      retry={() => void query.refetch()}
    />
  );
  return (
    <SharePanel
      title={
        title ??
        (topic === "roundShare" ? t("portal.roundShare.posterTitle") : t(`portal.${topic}.title`))
      }
      pages={
        pages && (
          <div {...applyStyles(styles.pageControls, pages.hasPoster && styles.tableActions)}>
            {pages.picker}
            {/* Keep open table dialogs mounted while rechecking access, with exports suspended. */}
            {query.isSuccess &&
              pages.tableActions({
                preview: query.data,
                supportsFiles: !!payload,
                checking: query.isFetching,
              })}
          </div>
        )
      }
      notice={denied ? undefined : feedback}
      format={format}
      onFormatChange={onFormatChange}
      artwork={
        denied ? null : (
          <ShareImageViewer alt={alt} urlRef={urlRef} pages={pages} fallback={fallback}>
            <img
              lang={locale}
              alt={alt}
              ref={showImage}
              data-outline="none"
              {...applyStyles(
                styles.inlineImage,
                !!pages && styles.paged,
                pages?.hasPoster && styles.withPoster,
                notice === "manualCaption" && styles.withCaption,
                notice === "manual" && styles.withLink,
              )}
            />
          </ShareImageViewer>
        )
      }
      message={
        <ShareMessage
          unavailableText={t(
            topic === "championShare" || topic === "standingsShare" || topic === "roundShare"
              ? `portal.${topic}.unavailable`
              : "portal.resultShare.graphicUnavailable",
          )}
        />
      }
      actions={
        !denied &&
        (topic === "resultShare" || topic === "fixtureShare" || !!blob) &&
        !query.isPending &&
        !query.isFetching && (
          <ShareActions
            topic={topic}
            busy={busy}
            onShare={payload ? share : undefined}
            onDownload={blob ? download : undefined}
            onCopyImage={blob && !payload && canCopyPng() ? copyImage : undefined}
            onCopy={copy}
            onCopyCaption={blob ? copyCaption : undefined}
            manualFieldRef={manualFieldRef}
            manualCaption={blob && notice === "manualCaption" ? caption : undefined}
            manualLink={notice === "manual" ? result.url : undefined}
          />
        )
      }
    />
  );
}
