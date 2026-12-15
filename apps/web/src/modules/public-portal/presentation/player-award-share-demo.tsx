import { useState } from "react";
import { MedalIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogTrigger,
  Button,
  Caption,
  Logo,
  applyStyles,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import background from "@/assets/background-match.webp";
import trophy from "@/assets/trophy-cup.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CUP_RUNNER_UP } from "@/shared/presentation/landing/cup-bracket.model.ts";
import { FictionalCrest } from "@/shared/presentation/landing/fictional-crest.tsx";
import { ShareActions, ShareMessage, SharePanel } from "./result-share-panel.tsx";
import { styles } from "./result-share-dialog.styles.ts";

// Storybook only. These invented awards represent a published decision and a permitted alias.
// A real ranking row contains neither a decision nor permission to redistribute its roster name.
const samples = {
  scorer: {
    alias: "Lima Nueve",
    club: CUP_RUNNER_UP.name,
    category: "scorer",
    value: 18,
    matches: 11,
  },
  assists: {
    alias: "Pase Lunar",
    club: CUP_RUNNER_UP.name,
    category: "assists",
    value: 12,
    matches: 10,
  },
  longNames: {
    alias: "El Arquitecto del Mediocampo",
    club: "Club Atlético Internacional de Miraflores",
    category: "assists",
    value: 14,
    matches: 12,
  },
} as const;

const copy = {
  es: {
    title: "Compartir premio",
    scorer: "Máximo goleador",
    assists: "Líder de asistencias",
    goals: "goles",
    assistsUnit: "asistencias",
    matches: "partidos",
    unavailable: "Este premio no está disponible para compartir.",
    copyDemo: "Demo · Se copiaría el enlace a la competición.",
  },
  en: {
    title: "Share award",
    scorer: "Top scorer",
    assists: "Most assists",
    goals: "goals",
    assistsUnit: "assists",
    matches: "matches",
    unavailable: "This award is unavailable for sharing.",
    copyDemo: "Demo · The competition link would be copied.",
  },
};

type Sample = keyof typeof samples;
type Format = "feed" | "story";
export const scenarios = [
  "scorer",
  "assists",
  "longNames",
  "noDecision",
  "noConsent",
  "withdrawOnAction",
  "loading",
  "error",
] as const;
export interface AwardDemoProps {
  readonly scenario: (typeof scenarios)[number];
  readonly format: Format;
  readonly fileSharing: boolean;
  readonly defaultOpen: boolean;
}

const art = stylex.create({
  background: { opacity: 0.42 },
  compactNumber: { fontSize: "30cqi" },
  attribution: { fontSize: "4cqi" },
  row: { display: "flex", alignItems: "center", justifyContent: "center", gap: "2cqi" },
  header: { width: "100%", justifyContent: "space-between" },
  cup: { height: "12cqi", width: "12cqi", objectFit: "contain" },
  competition: { fontSize: "5.7cqi", fontWeight: 700 },
  demo: { color: colors.mutedForeground, fontSize: "3.8cqi", letterSpacing: ".09em" },
  category: { fontSize: "5.5cqi", fontWeight: 700 },
  medal: { color: colors.primary },
  performance: { display: "grid", justifyItems: "center", gap: "2cqi" },
  number: {
    color: colors.primary,
    fontSize: "35cqi",
    lineHeight: 1,
    fontWeight: 700,
    letterSpacing: "-.055em",
  },
  record: { fontSize: "4.9cqi", lineHeight: 1.25, color: colors.mutedForeground },
  recipient: { display: "grid", justifyItems: "center", gap: "2cqi", width: "100%" },
  name: { fontSize: "9cqi", lineHeight: 1.05, textWrap: "balance", overflowWrap: "anywhere" },
  long: { fontSize: "7.2cqi" },
  club: { fontSize: "4.5cqi", lineHeight: 1.15, textWrap: "balance", maxWidth: "76cqi" },
  crest: { width: "7cqi", height: "8cqi", flexShrink: 0 },
});

function AwardArtwork({ sample, format }: { readonly sample: Sample; readonly format: Format }) {
  const { locale } = useI18n();
  const labels = copy[locale];
  const { alias, category, club, value, matches } = samples[sample];
  const heading = labels[category];
  const unit = category === "scorer" ? labels.goals : labels.assistsUnit;
  const competition = "Copa Apertura";
  const destination = "futrob.example/apertura";
  const story = format === "story";
  return (
    <div
      role="img"
      aria-label={[
        "Demo",
        competition,
        heading,
        alias,
        club,
        value + " " + unit,
        matches + " " + labels.matches,
        "Futrob",
        destination,
      ].join(". ")}
      {...applyStyles(styles.artwork, story && styles.story)}
    >
      <img
        alt=""
        data-outline="none"
        src={background}
        {...applyStyles(styles.backdrop, art.background)}
      />
      <div {...applyStyles(styles.composition, story && styles.storyComposition)}>
        <div {...applyStyles(art.row, art.header)}>
          <span {...applyStyles(art.row, typography.heading, art.competition)}>
            <img alt="" data-outline="none" src={trophy} {...applyStyles(art.cup)} />
            {competition}
          </span>
          <span {...applyStyles(typography.label, art.demo)}>DEMO</span>
        </div>
        <div {...applyStyles(art.performance)}>
          <span {...applyStyles(typography.label, art.row, art.category)}>
            <MedalIcon aria-hidden="true" weight="fill" size="1.25em" {...applyStyles(art.medal)} />
            {heading}
          </span>
          <span
            {...applyStyles(
              typography.score,
              art.number,
              sample === "longNames" && art.compactNumber,
            )}
          >
            {value}
          </span>
          <span {...applyStyles(typography.label, art.record)}>
            {unit} · {matches} {labels.matches}
          </span>
        </div>
        <div {...applyStyles(art.recipient)}>
          <span {...applyStyles(typography.heading, art.name, sample === "longNames" && art.long)}>
            {alias}
          </span>
          <span {...applyStyles(art.row, typography.label, art.club)}>
            <FictionalCrest crest={CUP_RUNNER_UP.crest} {...applyStyles(art.crest)} />
            {club}
          </span>
        </div>
        <div {...applyStyles(typography.caption, styles.attribution, art.attribution)}>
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

export function AwardDemo({ scenario, defaultOpen, format, fileSharing }: AwardDemoProps) {
  const { locale, t } = useI18n();
  const labels = copy[locale];
  const [withdrawn, setWithdrawn] = useState(false);
  const [open, setOpen] = useState(defaultOpen);
  if (scenario === "noConsent" || scenario === "noDecision" || (withdrawn && !open)) {
    return <Caption as="p">{labels.unavailable}</Caption>;
  }
  return (
    <AdaptiveDialog open={open} onOpenChange={setOpen}>
      {!withdrawn && (
        <AdaptiveDialogTrigger render={<Button variant="outline" />}>
          <ShareNetworkIcon aria-hidden="true" />
          {labels.title}
        </AdaptiveDialogTrigger>
      )}
      <AdaptiveDialogContent closeLabel={t("common.close")}>
        {withdrawn ? (
          <SharePanel
            title={labels.title}
            message={<ShareMessage unavailableText={labels.unavailable} />}
          />
        ) : (
          <AwardPreview
            scenario={scenario}
            initialFormat={format}
            fileSharing={fileSharing}
            withdraw={() => setWithdrawn(true)}
          />
        )}
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function AwardPreview({
  scenario,
  initialFormat,
  fileSharing,
  withdraw,
}: {
  readonly scenario: Exclude<AwardDemoProps["scenario"], "noConsent" | "noDecision">;
  readonly initialFormat: Format;
  readonly fileSharing: boolean;
  readonly withdraw: () => void;
}) {
  const { locale, t } = useI18n();
  const labels = copy[locale];
  const [format, setFormat] = useState(initialFormat);
  const [failed, setFailed] = useState(scenario === "error");
  const [notice, setNotice] = useState(t("portal.resultShare.preview"));
  if (failed || scenario === "loading")
    return (
      <SharePanel
        title={labels.title}
        message={
          <ShareMessage
            loading={scenario === "loading"}
            retry={failed ? () => setFailed(false) : undefined}
          />
        }
      />
    );
  const sample = scenario === "withdrawOnAction" || scenario === "error" ? "scorer" : scenario;
  const simulate = (message: string) =>
    scenario === "withdrawOnAction" ? withdraw() : setNotice(message);
  return (
    <SharePanel
      title={labels.title}
      format={format}
      notice={notice}
      onFormatChange={(next) => {
        setFormat(next);
        setNotice(t("portal.resultShare.preview"));
      }}
      artwork={<AwardArtwork sample={sample} format={format} />}
      actions={
        <ShareActions
          onShare={fileSharing ? () => simulate(t("portal.resultShare.shareDemo")) : undefined}
          onDownload={() => simulate(t("portal.resultShare.downloadDemo"))}
          onCopy={() => simulate(labels.copyDemo)}
        />
      }
    />
  );
}
