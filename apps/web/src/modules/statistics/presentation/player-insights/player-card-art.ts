import { DARK_THEME, oklchToHex, resolveThemeColor } from "@futrob/ui-tokens";
import { radarPoint, radarOutline } from "./radar-geometry.ts";

export const CARD_THEMES = ["graphite", "lime", "olive"] as const;
export type CardTheme = (typeof CARD_THEMES)[number];
export const CARD_LAYOUTS = ["radar", "bars"] as const;
export type CardLayout = (typeof CARD_LAYOUTS)[number];

/** 4:5, the tallest portrait social feeds show without cropping. */
export const CARD_SIZE = { width: 1080, height: 1350 };

/** Every word and figure in the image, already localized. Nothing else is drawn. */
export type PlayerCardArt = {
  readonly gamertag: string;
  readonly club: string;
  readonly initials: string;
  readonly position: string;
  readonly rating: string;
  readonly ratingLabel: string;
  readonly attributes: readonly { readonly label: string; readonly score: number | null }[];
  readonly stats: readonly { readonly label: string; readonly value: string }[];
  readonly period: string;
  readonly sample: string;
};

export type CardCrest = { readonly image: CanvasImageSource; readonly backed: boolean };

type Palette = {
  readonly background: string;
  readonly panel: string;
  readonly text: string;
  readonly muted: string;
  readonly accent: string;
  readonly line: string;
};

function color(token: string): string {
  const resolved = resolveThemeColor(token, DARK_THEME);
  if (!resolved) throw new Error(`unknown color token: ${token}`);
  return oklchToHex(resolved);
}

/** Built from the product tokens, so an exported image matches the app. */
export function cardPalette(theme: CardTheme): Palette {
  const graphite = color("palette-graphite-deep");
  const white = color("palette-white-cool");
  const lime = color("palette-lime");
  switch (theme) {
    case "graphite":
      return {
        background: graphite,
        panel: color("palette-charcoal"),
        text: white,
        muted: color("palette-gray-light"),
        accent: lime,
        line: color("palette-slate"),
      };
    case "lime":
      return {
        background: lime,
        panel: color("palette-lime-soft"),
        text: graphite,
        muted: color("palette-olive"),
        accent: graphite,
        line: color("palette-olive"),
      };
    case "olive":
      return {
        background: color("palette-olive"),
        panel: graphite,
        text: white,
        muted: color("palette-gray-light"),
        accent: lime,
        line: color("palette-slate"),
      };
    default: {
      const _exhaustive: never = theme;
      return _exhaustive;
    }
  }
}

export const CARD_FONT = '"Satoshi Variable", system-ui, sans-serif';
const MARGIN = 80;
const PANEL = { x: MARGIN, y: 430, width: CARD_SIZE.width - MARGIN * 2, height: 560 };

type TextOptions = {
  readonly size: number;
  readonly weight: 500 | 700;
  readonly color: string;
  readonly align?: CanvasTextAlign;
  readonly maxWidth?: number;
};

/** Shrinks a long name to 60 % at most and then shortens it with an ellipsis. */
function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, o: TextOptions) {
  const maxWidth = o.maxWidth ?? Number.POSITIVE_INFINITY;
  let size = o.size;
  const font = () => {
    ctx.font = `${o.weight} ${size}px ${CARD_FONT}`;
  };
  font();
  while (ctx.measureText(value).width > maxWidth && size > o.size * 0.6) {
    size -= 2;
    font();
  }
  const letters = Array.from(value);
  let shown = value;
  while (letters.length > 1 && ctx.measureText(shown).width > maxWidth) {
    letters.pop();
    shown = `${letters.join("")}…`;
  }
  ctx.fillStyle = o.color;
  ctx.textAlign = o.align ?? "left";
  ctx.fillText(shown, x, y);
}

function box(
  ctx: CanvasRenderingContext2D,
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  radius: number,
  fill: string,
) {
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.width, rect.height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawCrest(
  ctx: CanvasRenderingContext2D,
  crest: CardCrest | null,
  initials: string,
  palette: Palette,
) {
  const size = 136;
  const center = { x: MARGIN + size / 2, y: MARGIN + size / 2 };
  if (!crest || crest.backed) {
    ctx.beginPath();
    ctx.arc(center.x, center.y, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = crest ? color("palette-white-cool") : palette.panel;
    ctx.fill();
  }
  if (crest) {
    const inner = crest.backed ? size * 0.76 : size;
    ctx.drawImage(crest.image, center.x - inner / 2, center.y - inner / 2, inner, inner);
    return;
  }
  text(ctx, initials, center.x, center.y + 19, {
    size: 54,
    weight: 700,
    color: palette.text,
    align: "center",
    maxWidth: size - 24,
  });
}

function drawRadar(
  ctx: CanvasRenderingContext2D,
  attributes: PlayerCardArt["attributes"],
  palette: Palette,
) {
  const center = { x: CARD_SIZE.width / 2, y: PANEL.y + 302 };
  const radius = 185;
  const trace = (points: readonly { readonly x: number; readonly y: number }[]) => {
    ctx.beginPath();
    points.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
  };
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 2;
  for (const ring of [25, 50, 75, 100]) {
    trace(attributes.map((_, i) => radarPoint(center, radius, i, attributes.length, ring)));
    ctx.stroke();
  }
  const outline = radarOutline(
    attributes.map(({ score }) => score),
    center,
    radius,
  );
  if (outline.closed) {
    trace(outline.points);
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = 0.22;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 6;
    ctx.lineJoin = "round";
    ctx.stroke();
  }
  for (const { x, y } of outline.points) {
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = palette.accent;
    ctx.fill();
  }
  attributes.forEach(({ label, score }, i) => {
    const at = radarPoint(center, radius + 34, i, attributes.length, 100);
    const side = at.x - center.x;
    const align = Math.abs(side) < 1 ? "center" : side > 0 ? "left" : "right";
    const top = Math.abs(side) < 1 ? at.y - 34 : at.y - 4;
    text(ctx, label, at.x, top, { size: 28, weight: 500, color: palette.muted, align });
    text(ctx, score === null ? "—" : String(Math.round(score)), at.x, top + 38, {
      size: 36,
      weight: 700,
      color: palette.text,
      align,
    });
  });
}

function drawBars(
  ctx: CanvasRenderingContext2D,
  attributes: PlayerCardArt["attributes"],
  palette: Palette,
) {
  const row = (PANEL.height - 60) / Math.max(1, attributes.length);
  const track = { x: PANEL.x + 290, width: PANEL.width - 440, height: 20 };
  attributes.forEach(({ label, score }, i) => {
    const middle = PANEL.y + 30 + row * (i + 0.5);
    text(ctx, label, PANEL.x + 48, middle + 12, {
      size: 34,
      weight: 500,
      color: palette.text,
      maxWidth: 220,
    });
    box(ctx, { ...track, y: middle - track.height / 2 }, 10, palette.line);
    if (score !== null && score > 0) {
      const width = Math.max(track.height, (track.width * score) / 100);
      box(ctx, { ...track, y: middle - track.height / 2, width }, 10, palette.accent);
    }
    text(
      ctx,
      score === null ? "—" : String(Math.round(score)),
      PANEL.x + PANEL.width - 48,
      middle + 14,
      {
        size: 42,
        weight: 700,
        color: palette.text,
        align: "right",
      },
    );
  });
}

/** Paints the whole card. Without a readable crest it uses the club initials. */
export function drawPlayerCard(
  ctx: CanvasRenderingContext2D,
  art: PlayerCardArt,
  options: {
    readonly theme: CardTheme;
    readonly layout: CardLayout;
    readonly crest: CardCrest | null;
  },
): void {
  const palette = cardPalette(options.theme);
  const { width, height } = CARD_SIZE;
  const right = width - MARGIN;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, width, height);

  drawCrest(ctx, options.crest, art.initials, palette);
  const beside = MARGIN + 136 + 32;
  text(ctx, art.club, beside, 142, {
    size: 40,
    weight: 700,
    color: palette.text,
    maxWidth: 420,
  });
  text(ctx, art.position, beside, 192, {
    size: 32,
    weight: 500,
    color: palette.muted,
    maxWidth: 420,
  });
  text(ctx, art.rating, right, 190, {
    size: 150,
    weight: 700,
    color: palette.accent,
    align: "right",
    maxWidth: 260,
  });
  text(ctx, art.ratingLabel, right, 236, {
    size: 26,
    weight: 500,
    color: palette.muted,
    align: "right",
    maxWidth: 320,
  });
  text(ctx, art.gamertag, MARGIN, 366, {
    size: 100,
    weight: 700,
    color: palette.text,
    maxWidth: width - MARGIN * 2,
  });

  box(ctx, PANEL, 40, palette.panel);
  if (options.layout === "radar") drawRadar(ctx, art.attributes, palette);
  else drawBars(ctx, art.attributes, palette);

  const column = (width - MARGIN * 2) / Math.max(1, art.stats.length);
  art.stats.forEach(({ label, value }, i) => {
    const x = MARGIN + column * (i + 0.5);
    text(ctx, value, x, 1108, {
      size: 84,
      weight: 700,
      color: palette.text,
      align: "center",
      maxWidth: column - 24,
    });
    text(ctx, label, x, 1156, {
      size: 30,
      weight: 500,
      color: palette.muted,
      align: "center",
      maxWidth: column - 24,
    });
  });
  text(ctx, art.period, MARGIN, 1240, {
    size: 28,
    weight: 500,
    color: palette.text,
    maxWidth: 660,
  });
  text(ctx, art.sample, MARGIN, 1280, {
    size: 28,
    weight: 500,
    color: palette.muted,
    maxWidth: 660,
  });
  text(ctx, "Futrob", right, 1280, {
    size: 44,
    weight: 700,
    color: palette.accent,
    align: "right",
  });
}
