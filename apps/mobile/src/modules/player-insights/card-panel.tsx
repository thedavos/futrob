import { useRef, useState } from "react";
import { Platform, useWindowDimensions, View } from "react-native";
import type Svg from "react-native-svg";
import type { PlayerCardDto } from "@futrob/api-contracts";
import { theme } from "@/theme/theme";
import { Button, Card, EmptyState, Tabs, Text } from "@/ui";
import { CoverageNotice, InsightState } from "./insight-parts";
import { insightsFormat, MISSING, type InsightsFormat } from "./insights-format";
import type { InsightsPeriod } from "./insights-period";
import { PLAYER_CARD_RATIO, PlayerCardSvg } from "./player-card-svg";
import { PLAYER_CARD_THEME_IDS, type PlayerCardThemeId } from "./player-card-themes";
import type { PlayerInsightsCopy } from "./player-insights-copy";
import { useMyPlayerCard, type PlayerPlusScope } from "./player-plus-data";
import { savePlayerCard, sharePlayerCard } from "./share-player-card";

const MAX_PREVIEW_WIDTH = 360;
const ATTRIBUTES = ["attack", "pass", "defense", "impact", "discipline"] as const;

export function CardPanel({
  scope,
  period,
  copy,
}: {
  scope: PlayerPlusScope;
  period: InsightsPeriod | undefined;
  copy: PlayerInsightsCopy;
}) {
  const query = useMyPlayerCard(scope, period);
  return (
    <InsightState query={query} copy={copy}>
      {(data) => (
        <>
          <CoverageNotice scope={data.scope} copy={copy} />
          {data.card.matches === 0 ? (
            <EmptyState title={copy.card.emptyTitle} description={copy.card.emptyDescription} />
          ) : (
            <ShareableCard card={data.card} copy={copy} />
          )}
        </>
      )}
    </InsightState>
  );
}

/** Everything the image shows, in words, for screen readers. */
export function playerCardText(
  card: PlayerCardDto,
  copy: PlayerInsightsCopy,
  format: InsightsFormat,
): string {
  const spoken = (value: string) => (value === MISSING ? copy.noData : value);
  const { futrobRating } = card;
  return [
    [card.gamertag, card.club.name, card.position, copy.roles[card.role]]
      .filter(Boolean)
      .join(" · "),
    futrobRating.status === "ready"
      ? `${copy.card.rating}: ${futrobRating.value}/99`
      : copy.card.ratingUnavailable,
    ...card.attributes.map(
      ({ attribute, score }) =>
        `${copy.attributes[attribute]}: ${spoken(format.number(score === null ? null : Math.round(score)))}`,
    ),
    `${copy.card.goals}: ${spoken(format.number(card.goals.total))}`,
    `${copy.card.assists}: ${spoken(format.number(card.assists.total))}`,
    copy.card.footer(copy.matches(card.matches), card.period ? format.period(card.period) : null),
  ].join("\n");
}

type ExportNotice = "shareFailed" | "shareUnavailable" | "saved" | "saveFailed";

function ShareableCard({ card, copy }: { card: PlayerCardDto; copy: PlayerInsightsCopy }) {
  const format = insightsFormat(copy);
  const window = useWindowDimensions();
  const image = useRef<Svg>(null);
  const [themeId, setThemeId] = useState<PlayerCardThemeId>("graphite");
  const [task, setTask] = useState<"share" | "save" | null>(null);
  const [notice, setNotice] = useState<ExportNotice | null>(null);
  // Offered once sharing did not work, and kept so the player can save other designs.
  const [canSave, setCanSave] = useState(false);
  // Screen padding on both sides; the card itself has none.
  const width = Math.round(Math.min(MAX_PREVIEW_WIDTH, window.width - theme.spacing[6] * 2));
  const text = playerCardText(card, copy, format);
  const { weights } = card.futrobRating.formula;
  const weighted = ATTRIBUTES.filter((attribute) => weights[attribute] > 0).map(
    (attribute) => `${copy.attributes[attribute]} ${format.percent(weights[attribute])}`,
  );
  const incomplete = [
    [copy.card.goals, card.goals.sampleCount],
    [copy.card.assists, card.assists.sampleCount],
  ] as const;

  const drawing = () => ({
    image: image.current,
    size: { width, height: Math.round(width * PLAYER_CARD_RATIO) },
  });

  async function share() {
    setTask("share");
    setNotice(null);
    try {
      if ((await sharePlayerCard(drawing())) === "unavailable") {
        setNotice("shareUnavailable");
        setCanSave(true);
      }
    } catch {
      setNotice("shareFailed");
      setCanSave(Platform.OS !== "ios");
    }
    setTask(null);
  }

  async function save() {
    setTask("save");
    setNotice(null);
    try {
      if ((await savePlayerCard(drawing())) === "saved") setNotice("saved");
    } catch {
      setNotice("saveFailed");
    }
    setTask(null);
  }

  return (
    <>
      <View style={{ gap: theme.spacing[1] }}>
        <Text role="title" accessibilityRole="header">
          {copy.card.title}
        </Text>
        <Text color="muted-foreground">{copy.card.description}</Text>
      </View>
      <Tabs
        variant="pills"
        label={copy.card.themeLabel}
        value={themeId}
        onChange={(id) => {
          setThemeId(id);
          setNotice(null);
        }}
        items={PLAYER_CARD_THEME_IDS.map((id) => ({ id, label: copy.card.themes[id] }))}
      />
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={text}
        style={{
          alignSelf: "center",
          borderRadius: theme.corner.xl,
          borderWidth: 1,
          borderColor: theme.colors.border,
          overflow: "hidden",
        }}
      >
        <PlayerCardSvg ref={image} card={card} themeId={themeId} copy={copy} width={width} />
      </View>
      {notice ? (
        <Text
          accessibilityRole="alert"
          color={notice === "shareFailed" || notice === "saveFailed" ? "danger" : "foreground"}
        >
          {copy.card[notice]}
        </Text>
      ) : null}
      <Button
        label={copy.card.share}
        loading={task === "share"}
        disabled={task === "save"}
        onPress={() => void share()}
      />
      {canSave ? (
        <Button
          variant="secondary"
          label={copy.card.save}
          loading={task === "save"}
          disabled={task === "share"}
          onPress={() => void save()}
        />
      ) : null}
      <Card>
        {card.futrobRating.status === "unavailable" ? (
          <Text>{copy.card.ratingUnavailable}</Text>
        ) : null}
        <Text role="caption" color="muted-foreground">
          {copy.card.formula(weighted.join(", "))}
        </Text>
        {incomplete.map(([label, count]) =>
          count < card.matches ? (
            <Text key={label} role="caption" color="muted-foreground">
              {copy.card.partialCount(label, copy.sample(count, card.matches))}
            </Text>
          ) : null,
        )}
      </Card>
    </>
  );
}
