import { svgTextStyle } from "@/ui/text";
import background from "../../../assets/player/background-default.png";
import { imageSource } from "@/ui/player-art";
import { useState, type Ref } from "react";
import Svg, { Circle, G, Image, Path, Rect, Text } from "react-native-svg";
import type { PlayerCardDto } from "@futrob/api-contracts";
import { theme } from "@/theme/theme";
import { RadarPlot } from "./radar-chart";
import { LOGO_PATH } from "@/ui/logo";
import { compactPeriod, insightsFormat, MISSING } from "./insights-format";
import { PLAYER_CARD_THEMES, type PlayerCardThemeId } from "./player-card-themes";
import type { PlayerInsightsCopy } from "./player-insights-copy";

/** Drawing units; the 4:5 portrait is shared at the size it is laid out. */
const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 55;
const INNER = WIDTH - MARGIN * 2;
const RATING_CENTER = WIDTH - MARGIN - 163;
const CREST = { x: WIDTH - MARGIN - 61, y: 342, r: 76 };
export const PLAYER_CARD_RATIO = HEIGHT / WIDTH;

/** SVG text does not wrap: shrink long names to the width they have, then cut them. */
function fit(text: string, size: number, width: number, smallest = size * 0.6) {
  // Satoshi Bold averages about 0.6 em per character.
  const wanted = width / (Math.max(text.length, 1) * 0.6);
  if (wanted >= smallest) return { text, fontSize: Math.min(size, wanted) };
  const room = Math.max(1, Math.floor(width / (smallest * 0.6)) - 1);
  return { text: `${text.slice(0, room).trimEnd()}…`, fontSize: smallest };
}

/**
 * The shareable card as one SVG, so the preview is exactly the exported image. It draws only
 * `PlayerCardDto`, which carries no private data.
 */
export function PlayerCardSvg({
  card,
  radar,
  themeId,
  copy,
  width,
  ref,
}: {
  card: PlayerCardDto;
  radar: boolean;
  themeId: PlayerCardThemeId;
  copy: PlayerInsightsCopy;
  width: number;
  ref?: Ref<Svg>;
}) {
  // Initials stay until the crest arrives, and for good if it never does.
  const [loadedCrest, setLoadedCrest] = useState<string | null>(null);
  const { crestUrl, initials, name } = card.club;
  const crestReady = crestUrl !== null && loadedCrest === crestUrl;
  const format = insightsFormat(copy);
  const preset = PLAYER_CARD_THEMES[themeId];
  const color = (part: keyof typeof preset) => theme.colors[preset[part]];

  const namesX = MARGIN;
  const gamertag = fit(card.gamertag, 68, INNER - 170);
  const club = fit([name, copy.roles[card.role]].filter(Boolean).join(" · "), 44, INNER - 170);
  const date = card.period
    ? compactPeriod(copy.locale, card.period, true)
    : copy.matches(card.matches);
  const footer = fit(date + " · FC Clubs", 43, INNER);
  const totals = [
    [copy.card.matches, format.number(card.matches)],
    [copy.card.goals, format.number(card.goals.total)],
    [
      copy.locale.startsWith("es") ? "Asist." : copy.card.assists,
      format.number(card.assists.total),
    ],
  ] as const;

  return (
    <Svg
      ref={ref}
      width={width}
      height={width * PLAYER_CARD_RATIO}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    >
      <Rect width={WIDTH} height={HEIGHT} fill={color("background")} />
      {themeId === "graphite" ? (
        <Image
          href={imageSource(background)}
          x={0}
          y={0}
          width={WIDTH}
          height={HEIGHT}
          preserveAspectRatio="xMidYMid slice"
        />
      ) : (
        <Path d="M495 1350 1080 765 M965 310 1080 195" stroke={color("accent")} strokeWidth={5} />
      )}

      <G transform={`translate(${MARGIN + 8} 92) scale(0.15) translate(-240 -197)`}>
        <Path d={LOGO_PATH} fillRule="evenodd" fill={color("accent")} />
      </G>
      <Text
        x={MARGIN + 129}
        y={167}
        {...svgTextStyle("display", 76, color("text"))}
        letterSpacing={0.75}
      >
        Futrob
      </Text>

      <Circle
        cx={CREST.x}
        cy={CREST.y}
        r={CREST.r}
        fill={crestReady ? "none" : theme.colors.muted}
      />
      {crestReady ? null : (
        <Text
          x={CREST.x}
          y={CREST.y + 22}
          textAnchor="middle"
          {...svgTextStyle("bold", 60, theme.colors.foreground)}
        >
          {initials}
        </Text>
      )}
      {crestUrl ? (
        <Image
          href={{ uri: crestUrl }}
          x={CREST.x - CREST.r + 14}
          y={CREST.y - CREST.r + 14}
          width={(CREST.r - 14) * 2}
          height={(CREST.r - 14) * 2}
          preserveAspectRatio="xMidYMid meet"
          onLoad={() => setLoadedCrest(crestUrl)}
        />
      ) : null}
      <Text
        x={namesX}
        y={328}
        letterSpacing={gamertag.fontSize * 0.055}
        {...svgTextStyle("display", gamertag.fontSize, color("text"))}
      >
        {gamertag.text}
      </Text>
      <Text
        x={namesX}
        y={407}
        letterSpacing={club.fontSize * 0.017}
        {...svgTextStyle("medium", club.fontSize, color("secondaryText"))}
      >
        {club.text}
      </Text>
      <Text
        x={RATING_CENTER}
        y={99}
        textAnchor="middle"
        {...svgTextStyle("medium", 40, color("secondaryText"))}
      >
        {copy.card.rating}
      </Text>
      <Text
        x={RATING_CENTER}
        y={209}
        letterSpacing={4}
        textAnchor="middle"
        {...svgTextStyle("bold", 104, color("text"))}
      >
        {card.futrobRating.status === "ready" ? String(card.futrobRating.value) : MISSING}
      </Text>
      {radar ? (
        <G transform={`translate(${WIDTH / 2} 728) scale(2.72)`}>
          <RadarPlot
            axes={card.attributes.map(({ attribute, score }) => ({
              score,
              label: copy.attributes[attribute].slice(0, 3).toUpperCase(),
            }))}
            accent={color("accent")}
            track={color("secondaryText")}
            text={color("text")}
          />
        </G>
      ) : (
        card.attributes.map(({ attribute, score }, index) => {
          const y = 470 + index * 117;
          return (
            <G key={attribute}>
              <Text x={MARGIN} y={y} {...svgTextStyle("medium", 36, color("text"))}>
                {copy.attributes[attribute]}
              </Text>
              <Text
                x={WIDTH - MARGIN}
                y={y}
                textAnchor="end"
                {...svgTextStyle("bold", 36, color("text"))}
              >
                {format.number(score === null ? null : Math.round(score))}
              </Text>
              <Rect x={MARGIN} y={y + 16} width={INNER} height={12} rx={6} fill={color("track")} />
              {score ? (
                <Rect
                  x={MARGIN}
                  y={y + 16}
                  width={(INNER * score) / 100}
                  height={12}
                  rx={6}
                  fill={color("accent")}
                />
              ) : null}
            </G>
          );
        })
      )}

      {totals.map(([label, value], index) => (
        <G key={label}>
          <Text
            x={index === 0 ? MARGIN + 3 : index === 1 ? WIDTH * 0.55 : WIDTH - MARGIN}
            textAnchor={index === 0 ? "start" : index === 1 ? "middle" : "end"}
            y={1080}
            letterSpacing={2.6}
            {...svgTextStyle("bold", 52, color("text"))}
          >
            {value + " " + label.toLowerCase()}
          </Text>
        </G>
      ))}
      <Text
        x={WIDTH / 2}
        textAnchor="middle"
        y={1177}
        letterSpacing={footer.fontSize * 0.014}
        {...svgTextStyle("medium", footer.fontSize, color("secondaryText"))}
      >
        {footer.text}
      </Text>
    </Svg>
  );
}
