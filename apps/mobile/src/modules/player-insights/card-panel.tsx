import { useRef, useState } from "react";
import { Platform, Pressable, useWindowDimensions, View } from "react-native";
import type Svg from "react-native-svg";
import type { PlayerCardDto } from "@futrob/api-contracts";
import { theme } from "@/theme/theme";
import { Button, Card, Dialog, EmptyState, Icon, Text } from "@/ui";
import { CoverageNotice, InsightState } from "./insight-parts";
import { insightsFormat, MISSING, type InsightsFormat } from "./insights-format";
import type { InsightsPeriod } from "./insights-period";
import { PLAYER_CARD_RATIO, PlayerCardSvg } from "./player-card-svg";
import {
  PLAYER_CARD_THEME_IDS,
  PLAYER_CARD_THEMES,
  type PlayerCardThemeId,
} from "./player-card-themes";
import type { PlayerInsightsCopy } from "./player-insights-copy";
import { useMyPlayerCard, type PlayerPlusScope } from "./player-plus-data";
import { savePlayerCard, sharePlayerCard } from "./share-player-card";

const MAX_PREVIEW_WIDTH = 358;
// Leave room for the tab bar, top inset, heading and the chart, theme and share controls.
const CARD_SCREEN_CHROME = 400;
const ATTRIBUTES = ["attack", "pass", "defense", "impact", "discipline"] as const;

export function CardPanel({
  scope,
  period,
  title,
  copy,
}: {
  scope: PlayerPlusScope;
  title?: string;
  period: InsightsPeriod | undefined;
  copy: PlayerInsightsCopy;
}) {
  const query = useMyPlayerCard(scope, period);
  return (
    <InsightState query={query} copy={copy}>
      {(data) => (
        <>
          {data.scope.coverage.status === "partial" ? (
            <CoverageNotice scope={data.scope} copy={copy} />
          ) : null}
          {data.card.matches === 0 ? (
            <EmptyState title={copy.card.emptyTitle} description={copy.card.emptyDescription} />
          ) : (
            <ShareableCard card={data.card} copy={copy} title={title} />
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

function ShareableCard({
  card,
  copy,
  title,
}: {
  card: PlayerCardDto;
  copy: PlayerInsightsCopy;
  title?: string;
}) {
  const [explaining, setExplaining] = useState(false);
  const format = insightsFormat(copy);
  const window = useWindowDimensions();
  const image = useRef<Svg>(null);
  const canRadar = card.attributes.length >= 3 && card.attributes.every((a) => a.score !== null);
  const [preferRadar, setPreferRadar] = useState(true);
  const [themeId, setThemeId] = useState<PlayerCardThemeId>("graphite");
  const [task, setTask] = useState<"share" | "save" | null>(null);
  const [notice, setNotice] = useState<ExportNotice | null>(null);
  // Offered once sharing did not work, and kept so the player can save other designs.
  const [canSave, setCanSave] = useState(false);
  // Screen padding on both sides; the card itself has none.
  const width = Math.floor(
    Math.min(
      MAX_PREVIEW_WIDTH,
      window.width - theme.spacing[4] * 2 - 2,
      Math.max(240, (window.height - CARD_SCREEN_CHROME) / PLAYER_CARD_RATIO),
    ),
  );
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

  const details = (
    <View style={{ gap: 12, paddingTop: 2 }}>
      <Text color="muted-foreground">{copy.card.description}</Text>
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
    </View>
  );
  return (
    <>
      {title ? (
        <View
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          <Text role="page" style={{ paddingTop: 4, marginBottom: -4 }} accessibilityRole="header">
            {title}
          </Text>
          <Pressable
            accessibilityLabel={copy.card.title}
            accessibilityRole="button"
            onPress={() => setExplaining(true)}
            style={{
              justifyContent: "center",
              alignItems: "flex-end",
              minWidth: 44,
              minHeight: 44,
              marginTop: -3,
              marginBottom: -11,
            }}
          >
            <Icon name="info" size={22} color="foreground" />
          </Pressable>
        </View>
      ) : null}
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
        <PlayerCardSvg
          radar={canRadar && preferRadar}
          ref={image}
          card={card}
          themeId={themeId}
          copy={copy}
          width={width}
        />
      </View>
      <View style={{ gap: theme.spacing[4] }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            columnGap: theme.spacing[6],
            rowGap: theme.spacing[2],
          }}
        >
          {canRadar ? (
            <Button
              variant="ghost"
              accent
              label={preferRadar ? copy.card.showBars : copy.card.showRadar}
              endIcon={preferRadar ? "statistics" : "target"}
              onPress={() => {
                setPreferRadar((current) => !current);
                setNotice(null);
              }}
            />
          ) : (
            <Text role="small" color="muted-foreground">
              {copy.card.themeLabel}
            </Text>
          )}
          <CardColors
            copy={copy.card}
            value={themeId}
            onChange={(id) => {
              setThemeId(id);
              setNotice(null);
            }}
          />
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
          endIcon="share"
          loading={task === "share"}
          disabled={task === "save"}
          onPress={() => void share()}
        />
      </View>
      {canSave ? (
        <Button
          variant="secondary"
          label={copy.card.save}
          loading={task === "save"}
          disabled={task === "share"}
          onPress={() => void save()}
        />
      ) : null}
      {title ? (
        <Dialog
          title={copy.card.title}
          closeLabel={copy.teammates.close}
          open={explaining}
          onClose={() => setExplaining(false)}
        >
          {details}
        </Dialog>
      ) : (
        <Card title={copy.card.title}>{details}</Card>
      )}
    </>
  );
}

function CardColors({
  copy,
  value,
  onChange,
}: {
  copy: PlayerInsightsCopy["card"];
  value: PlayerCardThemeId;
  onChange: (id: PlayerCardThemeId) => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={copy.themeLabel}
      style={{ flexDirection: "row", maxWidth: "100%", gap: theme.spacing[3] }}
    >
      {PLAYER_CARD_THEME_IDS.map((id) => {
        const checked = id === value;
        const palette = PLAYER_CARD_THEMES[id];
        return (
          <Pressable
            key={id}
            accessibilityRole="radio"
            accessibilityLabel={copy.themes[id]}
            aria-checked={checked}
            onPress={() => {
              if (!checked) onChange(id);
            }}
            style={({ pressed }) => ({
              minWidth: theme.controlHeight,
              minHeight: theme.controlHeight,
              flexShrink: 1,
              alignItems: "center",
              paddingTop: theme.spacing[1],
              gap: theme.spacing[2],
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: theme.corner.full,
                backgroundColor: theme.colors[palette.background],
                borderColor: theme.colors["muted-foreground"],
                borderWidth: checked ? 0 : 1,
                outlineWidth: checked ? 2 : 0,
                outlineOffset: 3,
                outlineColor: theme.colors.foreground,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {checked ? <Icon name="check" size={18} color={palette.text} /> : null}
            </View>
            <Text
              role="small"
              color={checked ? "foreground" : "muted-foreground"}
              style={{ textAlign: "center" }}
            >
              {copy.themes[id]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
