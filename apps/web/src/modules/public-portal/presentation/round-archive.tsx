import { useId, useMemo, useRef, useState } from "react";
import { DownloadSimpleIcon, FileZipIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import type { PublicCalendarEntryDto } from "@futrob/api-contracts";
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
  useObjectUrl,
} from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { readRoundMatch, readRoundMatches, sameScore } from "./round-match.ts";
import { calendarRoundId, calendarRounds } from "./public-portal-model.ts";
import type { RoundSource } from "./round-share-button.tsx";
import { archiveErrorText, type GraphicProps } from "./use-result-graphic.ts";
import type { createPngZip } from "./png-zip.ts";
import { imageShareHint, prepareImageShare, shareData } from "./web-share.ts";
import { styles } from "./result-share-dialog.styles.ts";

type Format = GraphicProps["format"];
export type PreparedRound = {
  readonly source: RoundSource;
  readonly timeZone: string;
  readonly versions: readonly string[];
};

export type RoundValidation = {
  readonly checking: boolean;
  readonly onPrepared: (value: PreparedRound | null) => void;
};

type Source = RoundValidation & {
  readonly title: string;
  readonly text: string;
  readonly url: string;
  readonly source: RoundSource;
  readonly timeZone: string;
  readonly onWithdrawn: () => void;
};

export function RoundArchive(
  props: Source & {
    readonly disabled: boolean;
  },
) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<Format | null>(null);
  const title = t("portal.roundShare.zipTitle");
  return (
    <AdaptiveDialog
      open={open}
      onOpenChange={(next) => {
        if (next) setFormat(null);
        else props.onPrepared(null);
        setOpen(next);
      }}
    >
      <AdaptiveDialogTrigger
        aria-label={title}
        disabled={props.disabled}
        render={<Button variant="outline" className={styles.action} />}
      >
        <FileZipIcon aria-hidden="true" />
        {t("portal.roundShare.zip")}
      </AdaptiveDialogTrigger>
      <AdaptiveDialogContent closeLabel={t("common.close")}>
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle>{title}</AdaptiveDialogTitle>
          <AdaptiveDialogDescription>
            {format
              ? props.title + " · " + t(`portal.resultShare.${format}`)
              : t("portal.roundShare.zipHint")}
          </AdaptiveDialogDescription>
        </AdaptiveDialogHeader>
        {open &&
          (format ? (
            <PrepareZip key={locale} {...props} format={format} />
          ) : (
            <AdaptiveDialogFooter className={styles.actions}>
              {(["feed", "story"] as const).map((option) => (
                <Button
                  dense
                  key={option}
                  variant="outline"
                  className={styles.action}
                  onClick={() => setFormat(option)}
                >
                  {t(`portal.resultShare.${option}`)} · {option === "feed" ? "4:5" : "9:16"}
                </Button>
              ))}
            </AdaptiveDialogFooter>
          ))}
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function sameEntry(before: PublicCalendarEntryDto, after: PublicCalendarEntryDto) {
  return (
    before.status === after.status &&
    before.resultRef === after.resultRef &&
    before.fixtureRef === after.fixtureRef &&
    before.scheduledStartAt === after.scheduledStartAt &&
    before.homeTeamName === after.homeTeamName &&
    before.awayTeamName === after.awayTeamName &&
    before.resultOrigin === after.resultOrigin &&
    sameScore(before.score, after.score)
  );
}

// Calendar references survive corrections. Recheck each image revision before
// exposing files for the first time and when returning from the system share sheet.
export async function checkPreparedRound(prepared: PreparedRound, signal: AbortSignal) {
  const {
    source: { round, sharing },
    timeZone,
    versions,
  } = prepared;
  if (versions.length !== round.entries.length) return { status: "not_found" } as const;
  // Calendars issued before round references still need the individual version checks.
  if (!round.roundRef && !(await readRoundMatches(prepared, signal, versions)))
    return { status: "not_found" } as const;
  const read = await sharing.readCalendar(signal, round.roundRef);
  signal.throwIfAborted();
  if (read.status !== "ready") return read;
  const calendar = read.data.calendar;
  const latest = calendarRounds(calendar.entries).find(
    (item) => calendarRoundId(item) === calendarRoundId(round),
  );
  if (
    !latest ||
    calendar.timeZone !== timeZone ||
    latest.entries.length !== round.entries.length ||
    !latest.entries.every((entry, index) => {
      if (!sameEntry(round.entries[index]!, entry)) return false;
      if (!round.roundRef) return true;
      const ref = entry.resultRef ?? entry.fixtureRef;
      return ref && read.data.graphicVersions?.[ref] === versions[index];
    })
  ) {
    return { status: "not_found" } as const;
  }
  return read;
}

function retryAfter(error: Error | null) {
  if (!(error instanceof FutrobApiError) || error.status !== 429) return null;
  const seconds = error.retryAfterSeconds;
  return seconds && seconds > 0 && seconds * 1000 <= 2147483647 ? seconds : null;
}

function PrepareZip(props: Source & { readonly format: Format }) {
  const { source, format, onWithdrawn } = props;
  const { matches, round, sharing } = source;
  const { portalRef } = matches;
  const { t, locale } = useI18n();
  const id = useId();
  const [completed, setCompleted] = useState(0);
  const [wait, setWait] = useState<number | null>(null);
  const partial = useRef<ReturnType<typeof createPngZip> | null>(null);
  const versions = useRef<string[]>([]);
  const query = useQuery({
    queryKey: ["round-zip", portalRef, calendarRoundId(round), format, locale, id],
    // TanStack cancels the retry on unmount. Each attempt starts at the first missing PNG.
    retry: (failureCount, error) => {
      const seconds = retryAfter(error);
      if (failureCount >= 2 || seconds === null) return false;
      setWait(seconds);
      return true;
    },
    retryDelay: (_, error) => (retryAfter(error) ?? 0) * 1000,
    networkMode: "always",
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      // TanStack retains the previous failureReason while the retry is in flight.
      setWait(null);
      const { createPngZip } = await import("./png-zip.ts");
      signal.throwIfAborted();
      const archive = (partial.current ??= createPngZip(
        `futrob-round-${round.roundNumber}-${locale}-${format}`,
      ));
      const api = browserSdkClient().publicPortal;
      function withdraw() {
        signal.throwIfAborted();
        onWithdrawn();
        return null;
      }
      try {
        while (archive.count < round.entries.length) {
          const index = archive.count;
          const entry = round.entries[index]!;
          const v = (await readRoundMatch(props, index, signal))?.version;
          signal.throwIfAborted();
          if (!v) return withdraw();
          const options = { v, format, locale };
          const bytes =
            entry.status === "scheduled"
              ? await api.getFixtureGraphic(portalRef, entry.fixtureRef, options, { signal })
              : await api.getResultGraphic(portalRef, entry.resultRef, options, { signal });
          signal.throwIfAborted();
          archive.append(bytes);
          versions.current.push(v);
          setCompleted(archive.count);
        }
        const prepared = { source, timeZone: props.timeZone, versions: versions.current };
        const read = await checkPreparedRound(prepared, signal);
        signal.throwIfAborted();
        if (read.status === "error") throw new Error("Public calendar read failed");
        if (read.status !== "ready") return withdraw();
        const result = archive.finish();
        props.onPrepared(prepared);
        return result;
      } catch (error) {
        if (error instanceof FutrobApiError && [401, 403, 404].includes(error.status))
          return withdraw();
        throw error;
      }
    },
  });
  const file = query.data?.zip ?? null;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"cancelled" | "shareFailed" | null>(null);
  const payload = useMemo(() => {
    if (!query.data) return null;
    const data = {
      files: query.data.files,
      title: sharing.competitionName + " · " + props.title,
      text: props.text,
      url: props.url,
    };
    return prepareImageShare(data);
  }, [query.data, sharing.competitionName, props.title, props.text, props.url]);
  async function shareImages() {
    if (!payload || busy || props.checking) return;
    setBusy(true);
    setNotice(null);
    setNotice(await shareData(payload));
    setBusy(false);
  }
  const url = useObjectUrl(file);
  const total = round.entries.length;
  return (
    <>
      <AdaptiveDialogBody>
        <Progress value={completed} max={total}>
          <ProgressLabel aria-live="polite">
            {wait
              ? t("portal.roundShare.zipWaiting", { seconds: wait })
              : t(
                  props.checking || (!file && completed === total)
                    ? "portal.roundShare.checking"
                    : payload
                      ? (imageShareHint(payload) ?? "portal.standingsShare.imagesReady")
                      : file
                        ? "portal.standingsShare.zipReady"
                        : "portal.standingsShare.preparingZip",
                )}
          </ProgressLabel>
          <ProgressValue>{() => `${completed} / ${total}`}</ProgressValue>
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
        {!props.checking && notice && (
          <div role="status" {...applyStyles(styles.archiveNotice)}>
            <Text>
              {t(
                notice === "cancelled"
                  ? "portal.resultShare.cancelled"
                  : "portal.standingsShare.shareFailed",
              )}
            </Text>
          </div>
        )}
        {query.isError && (
          <div role="alert" {...applyStyles(styles.archiveNotice)}>
            <Text>{archiveErrorText(query.error, t)}</Text>
          </div>
        )}
      </AdaptiveDialogBody>
      <AdaptiveDialogFooter>
        {file && url && !props.checking ? (
          <>
            {payload && (
              <Button
                dense
                className={styles.action}
                disabled={busy}
                focusableWhenDisabled
                onClick={shareImages}
              >
                <ShareNetworkIcon aria-hidden="true" />
                {t("portal.standingsShare.shareImages")}
              </Button>
            )}
            <Button
              dense
              variant={payload ? "outline" : "default"}
              className={styles.action}
              nativeButton={false}
              render={<a href={url} download={file.name} />}
            >
              <DownloadSimpleIcon aria-hidden="true" />
              {t("portal.standingsShare.downloadZip")}
            </Button>
          </>
        ) : (
          <>
            <AdaptiveDialogClose render={<Button dense variant="outline" />}>
              {t("common.cancel")}
            </AdaptiveDialogClose>
            {query.isError && (
              <Button dense onClick={() => void query.refetch()}>
                {t("portal.standingsShare.resumeZip")}
              </Button>
            )}
          </>
        )}
      </AdaptiveDialogFooter>
    </>
  );
}
