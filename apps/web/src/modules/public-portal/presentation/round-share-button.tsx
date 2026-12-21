import { useRef, useState } from "react";
import { CopyIcon, ImageIcon, LinkSimpleIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import type { GetPublicCalendarResponse, PublicCalendarEntryDto } from "@futrob/api-contracts";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogTrigger,
  Button,
  Textarea,
} from "@futrob/ui";
import { useCopyFeedback } from "@/shared/presentation/use-copy-feedback.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  calendarRoundId,
  calendarRoundLabel,
  calendarRounds,
  type CalendarRound,
  type PortalRead,
} from "./public-portal-model.ts";
import { ShareMessage, SharePanel } from "./result-share-panel.tsx";
import { styles } from "./result-share-dialog.styles.ts";
import { fixtureKickoff, scoreLines } from "./result-summary.ts";
import type { FixtureSharing, ResultSharing } from "./result-share-dialog.tsx";
import {
  checkPreparedRound,
  RoundArchive,
  type PreparedRound,
  type RoundValidation,
} from "./round-archive.tsx";
import { RoundPoster } from "./round-poster-panel.tsx";
import { sharedStyles } from "./public-portal-shared.styles.ts";
import { canShareData, shareData } from "./web-share.ts";

export interface RoundSharing {
  readonly competitionName: string;
  readonly calendarUrl: string;
  readonly readCalendar: (
    signal: AbortSignal,
    roundRef?: string,
  ) => Promise<PortalRead<GetPublicCalendarResponse>>;
}

type OfficialEntry = PublicCalendarEntryDto & {
  status: "official";
  resultRef: string;
  score: NonNullable<PublicCalendarEntryDto["score"]>;
};
type FixtureEntry = PublicCalendarEntryDto & { status: "scheduled"; fixtureRef: string };
type CompleteRound = Omit<CalendarRound, "entries"> & {
  readonly entries: readonly OfficialEntry[] | readonly FixtureEntry[];
};

function isSchedule(entries: CompleteRound["entries"]): entries is readonly FixtureEntry[] {
  return entries[0]?.status === "scheduled";
}

function entryRef(entry: OfficialEntry | FixtureEntry) {
  return entry.status === "scheduled" ? entry.fixtureRef : entry.resultRef;
}

export function shareableRound(round: CalendarRound): round is CompleteRound {
  const { entries } = round;
  if (entries.length < 2) return false;
  if (entries[0]?.status === "scheduled") {
    return (
      entries.every(
        (entry) => entry.status === "scheduled" && entry.fixtureRef && entry.score === null,
      ) && new Set(entries.map((entry) => entry.fixtureRef)).size === entries.length
    );
  }
  return (
    entries.every(
      (entry) =>
        entry.status === "official" &&
        entry.resultRef &&
        entry.score?.length &&
        entry.resultOrigin !== undefined,
    ) && new Set(entries.map((entry) => entry.resultRef)).size === entries.length
  );
}

export type RoundSource = {
  readonly matches: ResultSharing & Partial<FixtureSharing>;
  readonly round: CompleteRound;
  readonly sharing: RoundSharing;
};

export function RoundShareButton(props: RoundSource) {
  const { t } = useI18n();
  const label = t("portal.roundShare.title");
  const roundName = calendarRoundLabel(props.round, t);
  return (
    <AdaptiveDialog>
      <AdaptiveDialogTrigger
        render={<Button variant="outline" className={sharedStyles.wrapLabel} />}
        aria-label={label + " · " + roundName}
      >
        <ShareNetworkIcon aria-hidden="true" />
        {label}
      </AdaptiveDialogTrigger>
      <AdaptiveDialogContent className={styles.shareDialog} closeLabel={t("common.close")}>
        <RoundContent {...props} title={roundName} />
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function RoundContent({
  matches,
  round,
  sharing,
  title,
}: RoundSource & { readonly title: string }) {
  const { portalRef } = matches;
  const [posterOpen, setPosterOpen] = useState(false);
  const [withdrawn, setWithdrawn] = useState(false);
  const [prepared, setPrepared] = useState<PreparedRound | null>(null);
  const { t } = useI18n();
  const query = useQuery({
    networkMode: "always",
    queryKey: ["share-round", portalRef, calendarRoundId(round)],
    queryFn: ({ signal }) =>
      prepared ? checkPreparedRound(prepared, signal) : sharing.readCalendar(signal),
    refetchInterval: ({ state }) => {
      const read = state.data;
      if (read?.status !== "ready") return false;
      const first = read.data.calendar.entries.find(
        (entry) => calendarRoundId(entry) === calendarRoundId(round),
      );
      if (first?.status !== "scheduled") return false;
      const remaining = Date.parse(first.scheduledStartAt) - Date.now();
      return remaining > 0 ? Math.min(remaining, 2147483647) : false;
    },
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const loading = query.isPending || query.isFetching;
  const failed = query.isError || query.data?.status === "error";
  const calendar = query.data?.status === "ready" ? query.data.data.calendar : undefined;
  const current =
    calendar &&
    calendarRounds(calendar.entries).find(
      (item) => calendarRoundId(item) === calendarRoundId(round),
    );
  // A new kickoff or corrected score can keep the reference. A change of lineup or status cannot.
  const expected = new Set(round.entries.map(entryRef));
  if (
    withdrawn ||
    failed ||
    !calendar ||
    !current ||
    !shareableRound(current) ||
    isSchedule(current.entries) !== isSchedule(round.entries) ||
    current.entries.length !== expected.size ||
    !current.entries.every((entry) => expected.has(entryRef(entry)))
  ) {
    return (
      <SharePanel
        title={title}
        message={
          <ShareMessage
            loading={loading}
            retry={
              failed
                ? () => {
                    setPrepared(null);
                    setPosterOpen(false);
                    void query.refetch();
                  }
                : undefined
            }
            errorText={t("portal.roundShare.error")}
            unavailableText={t("portal.roundShare.unavailable")}
          />
        }
      />
    );
  }
  const heading = sharing.competitionName + " · " + title;
  const { entries } = current;
  const text = isSchedule(entries)
    ? heading + "\n" + scheduleText(entries, calendar.timeZone, t)
    : [heading, ...resultLines(entries, t)].join("\n\n");
  return (
    <RoundPreview
      calendarUpdatedAt={query.dataUpdatedAt}
      posterOpen={posterOpen}
      onPosterOpenChange={(open) => {
        if (open) void query.refetch();
        setPosterOpen(open);
      }}
      checking={loading}
      onPrepared={setPrepared}
      source={{ matches, sharing, round: current }}
      timeZone={calendar.timeZone}
      onWithdrawn={() => setWithdrawn(true)}
      title={title}
      label={t(isSchedule(entries) ? "portal.roundShare.fixtures" : "portal.roundShare.results")}
      text={text}
      url={sharing.calendarUrl + "#" + calendarRoundId(round)}
    />
  );
}

function scheduleText(entries: readonly FixtureEntry[], timeZone: string, t: Translator) {
  const lines = [t("portal.header.timeZone", { zone: timeZone })];
  let previous: string | undefined;
  for (const entry of entries) {
    if (entry.scheduledStartAt !== previous) {
      lines.push("", fixtureKickoff(entry.scheduledStartAt, timeZone, t.locale, "short"));
      previous = entry.scheduledStartAt;
    }
    lines.push(t("portal.encounter.label", { home: entry.homeTeamName, away: entry.awayTeamName }));
  }
  return lines.join("\n");
}

function resultLines(entries: readonly OfficialEntry[], t: Translator) {
  return entries.map((entry) => {
    const scores = scoreLines(entry.homeTeamName, entry.awayTeamName, entry.score, t).join("\n");
    if (!entry.resultOrigin) return scores;
    const origin = t(`portal.encounter.origin.${entry.resultOrigin}`);
    return entry.score.length === 1 ? scores + " · " + origin : origin + "\n" + scores;
  });
}

function RoundPreview({
  calendarUpdatedAt,
  posterOpen,
  onPosterOpenChange,
  checking,
  onPrepared,
  source,
  timeZone,
  onWithdrawn,
  label,
  title,
  text,
  url,
}: RoundValidation & {
  readonly calendarUpdatedAt: number;
  readonly posterOpen: boolean;
  readonly onPosterOpenChange: (open: boolean) => void;
  readonly source: RoundSource;
  readonly timeZone: string;
  readonly onWithdrawn: () => void;
  readonly label: string;
  readonly title: string;
  readonly text: string;
  readonly url: string;
}) {
  const { t, locale } = useI18n();
  const field = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<
    "hint" | "cancelled" | "shareFailed" | "manualCaption" | "manualLink"
  >("hint");
  const { copyToClipboard } = useCopyFeedback({ timeout: 0, failure: "inline" });
  const caption = text + "\n\n" + url;
  const data = { title, text, url };
  const supported = canShareData(data);
  const archive =
    !isSchedule(source.round.entries) || source.matches.readFixture ? (
      <RoundArchive
        checking={checking}
        onPrepared={onPrepared}
        text={text}
        url={url}
        source={source}
        timeZone={timeZone}
        onWithdrawn={onWithdrawn}
        title={title}
        disabled={busy || checking}
      />
    ) : null;
  async function copy(target: "caption" | "link") {
    if (busy || checking) return;
    setBusy(true);
    const linkOnly = target === "link";
    const copied = linkOnly
      ? await copyToClipboard(url)
      : await copyToClipboard(caption, t("portal.resultShare.captionCopied"));
    if (copied) {
      setNotice("hint");
    } else {
      setNotice(linkOnly ? "manualLink" : "manualCaption");
      const preview = field.current;
      if (preview) {
        preview.focus();
        // The canonical URL is the final line, even when it wraps on a phone.
        const end = preview.value.length;
        preview.setSelectionRange(linkOnly ? end - url.length : 0, end);
        preview.scrollTop = linkOnly ? preview.scrollHeight : 0;
      }
    }
    setBusy(false);
  }
  async function share() {
    if (busy || checking) return;
    setBusy(true);
    const outcome = await shareData(data);
    setNotice(outcome ?? "hint");
    setBusy(false);
  }
  return (
    <SharePanel
      title={title}
      notice={
        notice === "hint" || notice === "shareFailed" || notice === "manualLink"
          ? t(`portal.roundShare.${notice}`)
          : t(`portal.resultShare.${notice}`)
      }
      message={
        <Textarea
          ref={field}
          className={styles.roundCaption}
          lang={locale}
          aria-label={label}
          readOnly
          rows={10}
          value={checking ? "" : caption}
        />
      }
      actions={
        <>
          <AdaptiveDialog open={posterOpen} onOpenChange={onPosterOpenChange}>
            <AdaptiveDialogTrigger
              render={
                <Button
                  className={[styles.action, !archive && styles.share]}
                  disabled={busy || checking}
                />
              }
            >
              <ImageIcon aria-hidden="true" />
              {t("portal.resultShare.singleImage")}
            </AdaptiveDialogTrigger>
            <AdaptiveDialogContent className={styles.shareDialog} closeLabel={t("common.close")}>
              {posterOpen && (
                <RoundPoster
                  calendarUpdatedAt={calendarUpdatedAt}
                  onWithdrawn={onWithdrawn}
                  source={source}
                  timeZone={timeZone}
                  text={text}
                  url={url}
                  checking={checking}
                />
              )}
            </AdaptiveDialogContent>
          </AdaptiveDialog>
          {archive}
          <Button
            className={styles.action}
            variant="outline"
            disabled={busy || checking}
            focusableWhenDisabled
            onClick={() => copy("caption")}
          >
            <CopyIcon aria-hidden="true" />
            {t("portal.resultShare.copyCaption")}
          </Button>
          <Button
            className={styles.action}
            variant="outline"
            disabled={busy || checking}
            focusableWhenDisabled
            onClick={() => copy("link")}
          >
            <LinkSimpleIcon aria-hidden="true" />
            {t("portal.resultShare.copy")}
          </Button>
          {supported && (
            <Button
              className={[styles.action, styles.share]}
              variant="outline"
              disabled={busy || checking}
              focusableWhenDisabled
              onClick={share}
            >
              <ShareNetworkIcon aria-hidden="true" />
              {t("portal.roundShare.share")}
            </Button>
          )}
        </>
      }
    />
  );
}
