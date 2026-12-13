import { useState, type ReactNode } from "react";
import { SealCheckIcon } from "@phosphor-icons/react";
import type { PublicMatchScoreDto, PublicResultOriginDto } from "@futrob/api-contracts";
import { AdaptiveDialogContent, applyStyles, Logo, typography } from "@futrob/ui";
import { SharePanel, ShareMessage, ShareActions } from "./result-share-panel.tsx";
import background from "@/assets/background-match.webp";
import trophy from "@/assets/trophy-cup.webp";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./result-share-dialog.styles.ts";

type Format = "feed" | "story";
type Team = { readonly name: string; readonly crest?: ReactNode };
export interface ResultPreview {
  readonly competition: string;
  readonly round: number;
  readonly home: Team;
  readonly away: Team;
  readonly scores:
    | readonly [PublicMatchScoreDto]
    | readonly [PublicMatchScoreDto, PublicMatchScoreDto];
  readonly origin?: PublicResultOriginDto;
  readonly destination: string;
}

export type PreviewState =
  | { readonly status: "ready"; readonly result: ResultPreview; readonly fileSharing: boolean }
  | { readonly status: "loading" | "unavailable" }
  | { readonly status: "error"; readonly retry: () => void };

function TeamIdentity({ team }: { readonly team: Team }) {
  return (
    <div {...applyStyles(styles.team)}>
      <div {...applyStyles(styles.crest)}>
        {team.crest ?? (
          <ClubCrestAvatar
            name={team.name}
            imageUrl={null}
            className={styles.avatar}
            fallbackClassName={styles.initials}
          />
        )}
      </div>
      <span
        {...applyStyles(typography.label, styles.name, team.name.length > 18 && styles.longName)}
      >
        {team.name}
      </span>
    </div>
  );
}

function ResultArtwork({
  t,
  result,
  format,
}: {
  readonly result: ResultPreview;
  readonly t: Translator;
  readonly format: Format;
}) {
  const { competition, home, away, scores, destination, origin } = result;
  const story = format === "story";
  const round = t("portal.calendar.round", { round: result.round });
  const official = t("encounters.list.status.official");
  const status = origin ? `${official} · ${t(`portal.encounter.origin.${origin}`)}` : official;
  const two = scores.length === 2;
  const matches = scores.map(({ homeGoals, awayGoals }, index) => {
    const label = two ? t("encounter.slot.label", { slot: index + 1 }) : "";
    return {
      homeGoals,
      awayGoals,
      label,
      text: `${label} ${home.name} ${homeGoals}–${awayGoals} ${away.name}`.trim(),
    };
  });

  return (
    <div
      role="img"
      lang={t.locale}
      aria-label={[
        competition,
        round,
        status,
        ...matches.map((match) => match.text),
        "Futrob",
        destination,
      ].join(". ")}
      {...applyStyles(styles.artwork, story && styles.story)}
    >
      <img alt="" data-outline="none" src={background} {...applyStyles(styles.backdrop)} />
      <div {...applyStyles(styles.composition, story && styles.storyComposition)}>
        <div {...applyStyles(styles.heading)}>
          <img alt="" data-outline="none" src={trophy} {...applyStyles(styles.trophy)} />
          <span {...applyStyles(typography.heading, styles.competition)}>{competition}</span>
          <span {...applyStyles(typography.label, styles.round)}>{round}</span>
        </div>
        <div {...applyStyles(styles.match, story && styles.storyMatch)}>
          <TeamIdentity team={home} />
          <div {...applyStyles(styles.scores, story && styles.storyScores)}>
            {matches.map(({ label, homeGoals, awayGoals }) => (
              <div key={label}>
                {label && <div {...applyStyles(typography.caption, styles.slot)}>{label}</div>}
                <div
                  {...applyStyles(
                    typography.score,
                    styles.score,
                    story && styles.storyScore,
                    (two || (!story && Math.max(homeGoals, awayGoals) >= 10)) && styles.wideScore,
                  )}
                >
                  <span {...applyStyles(homeGoals > awayGoals && styles.leader)}>{homeGoals}</span>
                  <span {...applyStyles(styles.separator)}>–</span>
                  <span {...applyStyles(awayGoals > homeGoals && styles.leader)}>{awayGoals}</span>
                </div>
              </div>
            ))}
          </div>
          <TeamIdentity team={away} />
        </div>
        <div {...applyStyles(typography.label, styles.status)}>
          <SealCheckIcon aria-hidden="true" weight="fill" size="1.25em" />
          {status}
        </div>
        <div {...applyStyles(typography.caption, styles.attribution)}>
          <span {...applyStyles(styles.brand)}>
            <Logo className={styles.mark} />
            Futrob
          </span>
          <span>{destination}</span>
        </div>
      </div>
    </div>
  );
}

/** Storybook preview only. Actions describe the proposed handoff without touching the device. */
interface ResultShareDialogProps {
  readonly state: PreviewState;
  readonly initialFormat?: Format;
}

export function ResultShareDialog(props: ResultShareDialogProps) {
  const { t } = useI18n();
  return (
    <AdaptiveDialogContent closeLabel={t("common.close")}>
      <PreviewContent {...props} />
    </AdaptiveDialogContent>
  );
}

function PreviewContent({ state, initialFormat = "feed" }: ResultShareDialogProps) {
  const { t } = useI18n();
  const [notice, setNotice] = useState<
    "preview" | "shareDemo" | "downloadDemo" | "copyDemo" | "captionDemo" | "imageDemo"
  >("preview");
  const [format, setFormat] = useState(initialFormat);
  return (
    <SharePanel
      title={t("portal.resultShare.title")}
      notice={t(`portal.resultShare.${notice}`)}
      format={format}
      onFormatChange={(value) => {
        setFormat(value);
        setNotice("preview");
      }}
      artwork={
        state.status === "ready" && <ResultArtwork result={state.result} format={format} t={t} />
      }
      message={
        <ShareMessage
          loading={state.status === "loading"}
          retry={state.status === "error" ? state.retry : undefined}
        />
      }
      actions={
        state.status === "ready" && (
          <ShareActions
            onShare={state.fileSharing ? () => setNotice("shareDemo") : undefined}
            onCopyImage={state.fileSharing ? undefined : () => setNotice("imageDemo")}
            onCopy={() => setNotice("copyDemo")}
            onCopyCaption={() => setNotice("captionDemo")}
            onDownload={() => setNotice("downloadDemo")}
          />
        )
      }
    />
  );
}
