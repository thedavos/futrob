import { useId, useMemo, useRef, useState } from "react";
import { DownloadSimpleIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import type { PlayerCardDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  Caption,
  ChoiceGroup,
  ChoiceGroupItem,
  Heading,
  Text,
  useExternalSync,
  vis,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { CATEGORY_KEYS } from "../player-profile/player-profile-copy.ts";
import { profileLayout } from "../player-profile/player-profile-layout.ts";
import { insightFormat, positionOrRole, ROLE_KEYS } from "./insights-copy.ts";
import { CoverageNotice, InsightsLoading, InsightsRefused } from "./insights-notices.tsx";
import {
  CARD_LAYOUTS,
  CARD_SIZE,
  CARD_THEMES,
  drawPlayerCard,
  type CardCrest,
  type CardLayout,
  type CardTheme,
  type PlayerCardArt,
} from "./player-card-art.ts";
import {
  canvasToPng,
  cardFileName,
  downloadFile,
  loadCardCrest,
  loadCardFonts,
  shareOrDownload,
} from "./player-card-export.ts";
import {
  insightsRefusal,
  usePlayerCardQuery,
  type PlayerInsightsScope,
} from "./player-insights-queries.ts";
import { styles } from "./player-insights.styles.ts";

export type CardDesign = { readonly theme: CardTheme; readonly layout: CardLayout };
export const DEFAULT_CARD_DESIGN: CardDesign = { theme: "graphite", layout: "radar" };

const THEME_KEYS = {
  graphite: "insights.card.theme.graphite",
  lime: "insights.card.theme.lime",
  olive: "insights.card.theme.olive",
} as const satisfies Record<CardTheme, ParameterlessMessageKey>;
const LAYOUT_KEYS = {
  radar: "insights.card.layout.radar",
  bars: "insights.card.layout.bars",
} as const satisfies Record<CardLayout, ParameterlessMessageKey>;

export function PlayerCardSection({
  scope,
  design,
  onDesignChange,
}: {
  readonly scope: PlayerInsightsScope;
  readonly design: CardDesign;
  readonly onDesignChange: (next: CardDesign) => void;
}) {
  const { t } = useI18n();
  const card = usePlayerCardQuery(scope);
  const refusal = insightsRefusal(card.error);
  if (refusal) return <InsightsRefused reason={refusal} onRecheck={() => void card.refetch()} />;
  if (!card.data) {
    return card.isError ? (
      <RetryAlert message={t("insights.card.error")} retry={() => void card.refetch()} t={t} />
    ) : (
      <InsightsLoading label={t("insights.card.loading")} />
    );
  }
  if (card.data.status !== "ready") {
    return (
      <Caption>
        {t(
          card.data.status === "needs_club"
            ? "player.statistics.needsClub.title"
            : "player.statistics.needsGameAccount.title",
        )}
      </Caption>
    );
  }
  return (
    <>
      <CoverageNotice scope={card.data.scope} />
      {card.data.card.matches === 0 ? (
        <Caption>{t("insights.card.empty")}</Caption>
      ) : (
        <CardStudio
          key={card.data.card.club.crestUrl}
          card={card.data.card}
          design={design}
          onDesignChange={onDesignChange}
        />
      )}
    </>
  );
}

function cardArt(card: PlayerCardDto, t: Translator, locale: Translator["locale"]): PlayerCardArt {
  const format = insightFormat(locale);
  const total = (value: number | null) => (value === null ? "—" : format.number(value));
  return {
    gamertag: card.gamertag,
    club: card.club.name,
    initials: card.club.initials,
    position: positionOrRole(card.position, card.role, t),
    rating: card.futrobRating.status === "ready" ? String(card.futrobRating.value) : "—",
    ratingLabel: t("insights.card.rating"),
    attributes: card.attributes.map(({ attribute, score }) => ({
      label: t(CATEGORY_KEYS[attribute]),
      score,
    })),
    stats: [
      { label: t("player.metric.matches"), value: format.number(card.matches) },
      { label: t("player.metric.goals"), value: total(card.goals.total) },
      { label: t("player.metric.assists"), value: total(card.assists.total) },
    ],
    period: card.period ? format.range(card.period) : t("player.noData"),
    sample: t("insights.card.sample", { count: card.matches }),
  };
}

function CardStudio({
  card,
  design,
  onDesignChange,
}: {
  readonly card: PlayerCardDto;
  readonly design: CardDesign;
  readonly onDesignChange: (next: CardDesign) => void;
}) {
  const { t, locale } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<ParameterlessMessageKey | null>(null);
  const art = useMemo(() => cardArt(card, t, locale), [card, t, locale]);
  const crestUrl = card.club.crestUrl;
  const [crest, setCrest] = useState<CardCrest | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const { theme, layout } = design;

  // Both arrive later, if at all: the card is complete with initials and the system font.
  useExternalSync(() => {
    let current = true;
    void loadCardFonts().then(() => {
      if (current) setFontsReady(true);
    });
    void loadCardCrest(crestUrl).then((loaded) => {
      if (current) setCrest(loaded);
    });
    return () => {
      current = false;
    };
  }, [crestUrl]);

  // The canvas is the preview and the export: the image on screen is the one downloaded.
  useExternalSync(() => {
    const context = canvas.current?.getContext("2d");
    if (context) drawPlayerCard(context, art, { theme, layout, crest });
  }, [art, theme, layout, crest, fontsReady]);

  async function exportCard(action: (file: File) => Promise<ParameterlessMessageKey | null>) {
    if (!canvas.current || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const png = await canvasToPng(canvas.current);
      setNotice(await action(new File([png], cardFileName(card.gamertag), { type: "image/png" })));
    } catch {
      setNotice("insights.card.exportError");
    } finally {
      setBusy(false);
    }
  }

  const summary = [
    ...art.attributes.map(({ label, score }) => ({
      label,
      value: score === null ? t("player.noData") : String(Math.round(score)),
    })),
    ...art.stats,
  ];
  return (
    <section
      aria-label={t("insights.card.title")}
      {...applyStyles(profileLayout.panel, styles.columns)}
    >
      <div>
        <canvas
          ref={canvas}
          role="img"
          aria-label={t("insights.card.alt", {
            gamertag: art.gamertag,
            club: art.club,
            position: art.position,
            rating: art.rating,
          })}
          width={CARD_SIZE.width}
          height={CARD_SIZE.height}
          {...applyStyles(styles.canvas)}
        />
        <ul {...applyStyles(vis.srOnly)}>
          {summary.map(({ label, value }) => (
            <li key={label}>
              {label}: {value}
            </li>
          ))}
          <li>
            {art.period} · {art.sample}
          </li>
        </ul>
      </div>
      <div {...applyStyles(styles.stack)}>
        <div {...applyStyles(styles.tight)}>
          <Heading as="h3" className={profileLayout.title}>
            {t("insights.card.title")}
          </Heading>
          <Caption>{t("insights.card.privacy")}</Caption>
        </div>
        <Choice
          label={t("insights.card.theme")}
          value={theme}
          options={CARD_THEMES.map((value) => ({ value, label: t(THEME_KEYS[value]) }))}
          onChange={(next) => onDesignChange({ ...design, theme: next })}
        />
        <Choice
          label={t("insights.card.layout")}
          value={layout}
          options={CARD_LAYOUTS.map((value) => ({ value, label: t(LAYOUT_KEYS[value]) }))}
          onChange={(next) => onDesignChange({ ...design, layout: next })}
        />
        <div {...applyStyles(styles.actions)}>
          <Button
            type="button"
            disabled={busy}
            aria-busy={busy}
            onClick={() =>
              void exportCard(async (file) => {
                downloadFile(file);
                return "insights.card.downloaded";
              })
            }
          >
            <DownloadSimpleIcon size={18} aria-hidden data-icon="inline-start" />
            {t("insights.card.download")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void exportCard(async (file) => {
                const outcome = await shareOrDownload(
                  file,
                  t("insights.card.shareTitle", { gamertag: card.gamertag }),
                );
                if (outcome === "dismissed") return null;
                return outcome === "shared"
                  ? "insights.card.shared"
                  : "insights.card.shareFallback";
              })
            }
          >
            <ShareNetworkIcon size={18} aria-hidden data-icon="inline-start" />
            {t("insights.card.share")}
          </Button>
        </div>
        <Caption role="status">{notice ? t(notice) : null}</Caption>
        <RatingFormula rating={card.futrobRating} />
      </div>
    </section>
  );
}

function Choice<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: Value;
  readonly options: readonly { readonly value: Value; readonly label: string }[];
  readonly onChange: (next: Value) => void;
}) {
  const id = useId();
  return (
    <div {...applyStyles(styles.tight)}>
      <Text look="label" id={id}>
        {label}
      </Text>
      <ChoiceGroup<Value>
        aria-labelledby={id}
        className={styles.options}
        value={value}
        onValueChange={(next) => onChange(next)}
      >
        {options.map((option) => (
          <ChoiceGroupItem key={option.value} appearance="pill" dense value={option.value}>
            {option.label}
          </ChoiceGroupItem>
        ))}
      </ChoiceGroup>
    </div>
  );
}

function RatingFormula({ rating }: { readonly rating: PlayerCardDto["futrobRating"] }) {
  const { t, locale } = useI18n();
  const format = insightFormat(locale);
  const { weights, role, max } = rating.formula;
  const terms = (["attack", "pass", "defense", "impact", "discipline"] as const)
    .filter((key) => weights[key] > 0)
    .map((key) => `${t(CATEGORY_KEYS[key])} ${format.percent(weights[key])}`);
  return (
    <div {...applyStyles(styles.callout)}>
      <strong {...applyStyles(styles.strong)}>{t("insights.card.rating")}</strong>
      {rating.status === "unavailable" ? (
        <Caption>
          {t("insights.card.ratingMissing", {
            attributes: rating.missingAttributes.map((key) => t(CATEGORY_KEYS[key])).join(", "),
          })}
        </Caption>
      ) : null}
      <Caption>
        {t("insights.card.formula", { max, role: t(ROLE_KEYS[role]), weights: terms.join(" · ") })}
      </Caption>
    </div>
  );
}
