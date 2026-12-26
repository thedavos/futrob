import { useState, type Ref } from "react";
import Svg, { Circle, ClipPath, Defs, G, Image, Path, Rect, Text } from "react-native-svg";
import type { PlayerCardDto } from "@futrob/api-contracts";
import { theme } from "@/theme/theme";
import { LOGO_PATH } from "@/ui/logo";
import { insightsFormat, MISSING } from "./insights-format";
import { PLAYER_CARD_THEMES, type PlayerCardThemeId } from "./player-card-themes";
import type { PlayerInsightsCopy } from "./player-insights-copy";

/** Drawing units; the 4:5 portrait is shared at the size it is laid out. */
const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 80;
const INNER = WIDTH - MARGIN * 2;
const CREST = { x: MARGIN + 90, y: 330, r: 90 };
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
  themeId,
  copy,
  width,
  ref,
}: {
  card: PlayerCardDto;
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
  const bold = theme.fontFamily.bold;
  const medium = theme.fontFamily.medium;

  const namesX = CREST.x + CREST.r + 40;
  const gamertag = fit(card.gamertag, 76, WIDTH - MARGIN - namesX);
  const club = fit(name, 42, WIDTH - MARGIN - namesX);
  const footer = fit(
    copy.card.footer(copy.matches(card.matches), card.period ? format.period(card.period) : null),
    30,
    INNER,
  );
  const totals = [
    [copy.card.matches, format.number(card.matches)],
    [copy.card.goals, format.number(card.goals.total)],
    [copy.card.assists, format.number(card.assists.total)],
  ] as const;

  return (
    <Svg
      ref={ref}
      width={width}
      height={width * PLAYER_CARD_RATIO}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    >
      <Defs>
        <ClipPath id="player-card-crest">
          <Circle cx={CREST.x} cy={CREST.y} r={CREST.r - 14} />
        </ClipPath>
      </Defs>
      <Rect width={WIDTH} height={HEIGHT} fill={color("background")} />
      <Rect width={WIDTH} height={16} fill={color("accent")} />

      <G transform={`translate(${MARGIN} 90) scale(0.14) translate(-240 -197)`}>
        <Path d={LOGO_PATH} fillRule="evenodd" fill={color("accent")} />
      </G>
      <Text x={MARGIN + 100} y={150} fill={color("text")} fontFamily={bold} fontSize={48}>
        Futrob
      </Text>

      <Circle
        cx={CREST.x}
        cy={CREST.y}
        r={CREST.r}
        fill={crestReady ? theme.colors.foreground : theme.colors.muted}
      />
      {crestReady ? null : (
        <Text
          x={CREST.x}
          y={CREST.y + 22}
          textAnchor="middle"
          fill={theme.colors.foreground}
          fontFamily={bold}
          fontSize={60}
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
          clipPath="url(#player-card-crest)"
          onLoad={() => setLoadedCrest(crestUrl)}
        />
      ) : null}
      <Text x={namesX} y={316} fill={color("text")} fontFamily={bold} fontSize={gamertag.fontSize}>
        {gamertag.text}
      </Text>
      <Text x={namesX} y={370} fill={color("text")} fontFamily={medium} fontSize={club.fontSize}>
        {club.text}
      </Text>
      <Text x={namesX} y={418} fill={color("secondaryText")} fontFamily={medium} fontSize={34}>
        {[card.position, copy.roles[card.role]].filter(Boolean).join(" · ")}
      </Text>

      <Text x={MARGIN} y={610} fill={color("accent")} fontFamily={bold} fontSize={180}>
        {card.futrobRating.status === "ready" ? String(card.futrobRating.value) : MISSING}
      </Text>
      <Text x={MARGIN + 240} y={560} fill={color("text")} fontFamily={bold} fontSize={44}>
        {copy.card.rating}
      </Text>
      <Text
        x={MARGIN + 240}
        y={608}
        fill={color("secondaryText")}
        fontFamily={medium}
        fontSize={34}
      >
        0–99
      </Text>

      {card.attributes.map(({ attribute, score }, index) => {
        const y = 710 + index * 78;
        return (
          <G key={attribute}>
            <Text x={MARGIN} y={y} fill={color("text")} fontFamily={medium} fontSize={36}>
              {copy.attributes[attribute]}
            </Text>
            <Text
              x={WIDTH - MARGIN}
              y={y}
              textAnchor="end"
              fill={color("text")}
              fontFamily={bold}
              fontSize={36}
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
      })}

      {totals.map(([label, value], index) => (
        <G key={label}>
          <Text
            x={MARGIN + (INNER / 3) * index}
            y={1170}
            fill={color("text")}
            fontFamily={bold}
            fontSize={76}
          >
            {value}
          </Text>
          <Text
            x={MARGIN + (INNER / 3) * index}
            y={1216}
            fill={color("secondaryText")}
            fontFamily={medium}
            fontSize={34}
          >
            {label}
          </Text>
        </G>
      ))}
      <Text
        x={MARGIN}
        y={1290}
        fill={color("secondaryText")}
        fontFamily={medium}
        fontSize={footer.fontSize}
      >
        {footer.text}
      </Text>
    </Svg>
  );
}
