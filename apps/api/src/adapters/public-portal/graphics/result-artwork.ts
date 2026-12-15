import type { Font } from "opentype.js";
import { teamInitials, ink, graphicCanvas, paper, muted, lime } from "./graphic-canvas.ts";
import { standingsArtwork, type StandingPage } from "./standings-artwork.ts";
import type {
  GetPublicResultGraphicQuery,
  GetPublicResultResponse,
  GetPublicFixtureResponse,
  GetPublicCoverResponse,
} from "@futrob/api-contracts";
import { oklchToHex, PALETTE } from "@futrob/ui-tokens";

type Champion = NonNullable<GetPublicCoverResponse["championGraphic"]>;
type Fixture = GetPublicFixtureResponse["fixture"];
type Match = GetPublicResultResponse["result"] | Fixture;
export type GraphicInput = Pick<GetPublicResultGraphicQuery, "format" | "locale"> & {
  readonly result: Match | StandingPage | Champion;
};

const labels = {
  es: {
    league: "Liga",
    groups: "Grupos",
    knockout: "Eliminación",
    playoffs: "Playoffs",
    swiss: "Fase suiza",
    round: "Jornada",
    match: "Partido",
    official: "Resultado oficial",
    manual_result: "Resultado manual",
    administrative_defeat: "Derrota administrativa",
    walkover: "Walkover",
    scan: "Ver resultado",
    calendar: "Ver calendario",
  },
  en: {
    league: "League",
    groups: "Groups",
    knockout: "Knockout",
    playoffs: "Playoffs",
    swiss: "Swiss stage",
    round: "Round",
    match: "Match",
    official: "Official result",
    manual_result: "Manual result",
    administrative_defeat: "Administrative defeat",
    walkover: "Walkover",
    scan: "View result",
    calendar: "View calendar",
  },
};

function kickoff({ scheduledStartAt, timeZone }: Fixture, locale: GraphicInput["locale"]) {
  const instant = new Date(scheduledStartAt);
  const date = new Intl.DateTimeFormat(locale === "es" ? "es-PE" : "en-US", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(instant);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "longOffset",
  }).formatToParts(instant);
  const value = (key: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === key)?.value ?? "";
  const zone = value("timeZoneName").replace("GMT", "UTC");
  return { date, time: value("hour") + ":" + value("minute"), zone };
}

export function graphicCopy({ result, locale }: GraphicInput & { result: Match }) {
  const t = labels[locale];
  const round = `${t[result.stageKind]} · ${t.round} ${result.roundNumber}`;
  if ("scheduledStartAt" in result) {
    return { round, kickoff: kickoff(result, locale), scan: t.calendar, matches: [] };
  }
  return {
    round,
    status: result.resultOrigin ? `${t.official} · ${t[result.resultOrigin]}` : t.official,
    scan: t.scan,
    matches: result.score.map(({ homeGoals, awayGoals }, i) => ({
      label: result.score.length > 1 ? `${t.match} ${i + 1}` : "",
      home: String(homeGoals),
      away: String(awayGoals),
      homeColor: homeGoals > awayGoals ? lime : paper,
      awayColor: awayGoals > homeGoals ? lime : paper,
    })),
  };
}

function crestBacking(x: number, y: number, size: number) {
  return `<circle cx="${x}" cy="${y}" r="${size * 0.55}" fill="${paper}"/>`;
}

function championArtwork(
  result: Champion,
  locale: GraphicInput["locale"],
  story: boolean,
  font: Font,
  hasCrest: boolean,
) {
  const { edge, paths, title, line, footer } = graphicCanvas(font, story);
  const top = story ? 250 : 96;
  const width = 1080 - 2 * edge;
  const size = championCrestSize(story);
  const center = story ? 810 : 525;
  const headline = locale === "es" ? "CAMPEÓN" : "CHAMPION";
  const name = result.champion.name;
  paths.push(`<rect width="1080" height="100%" fill="${ink}" fill-opacity=".36"/>`);
  title(result.competitionName, edge + 152, top + 62, width - 152, story ? 60 : 52, "left");
  line(
    headline,
    540,
    story ? 600 : 365,
    Math.min(story ? 174 : 150, width / font.getAdvanceWidth(headline, 1)),
    lime,
  );
  // A pair of laurel branches frames the public club badge.
  for (const side of [-1, 1]) {
    const leaves = Array.from(
      { length: 8 },
      (_, i) =>
        `<g transform="rotate(${i * 12 - 24} 0 0) translate(210 0)"><path d="M0 0 Q-38 -16 -32 -55 Q-6 -45 0 0 M0 0 Q38 -12 42 -50 Q10 -43 0 0"/></g>`,
    ).join("");
    paths.push(
      `<g fill="${lime}" transform="translate(540 ${center}) scale(${side * (story ? 0.95 : 0.8)} ${story ? 0.95 : 0.8})"><path d="M182 -105 A210 210 0 0 1 52 203" stroke="${lime}" stroke-width="5" fill="none"/>${leaves}</g>`,
    );
  }
  paths.push(
    `<circle cx="540" cy="${center}" r="${size / 2 + 12}" fill="${hasCrest ? paper : ink}" stroke="${muted}" stroke-opacity=".4" stroke-width="3"/>`,
  );
  if (!hasCrest) {
    const initials = teamInitials(name);
    const scale = Math.min(size * 0.45, (size - 12) / font.getAdvanceWidth(initials, 1));
    line(initials, 540, center + scale * 0.35, scale);
  }
  title(name, 540, story ? 1124 : 799, width, story ? 104 : 96);
  return {
    crests: [{ left: 540 - size / 2, top: center - size / 2, size }],
    trophy: { left: edge, top },
    ...footer(result.url, locale === "es" ? "Ver competición" : "View competition", true),
  };
}

export const championCrestSize = (story: boolean) => (story ? 252 : 216);

function drawScore(
  font: Font,
  line: ReturnType<typeof graphicCanvas>["line"],
  match: ReturnType<typeof graphicCopy>["matches"][number],
  width: number,
  y: number,
  base: number,
  max: number,
) {
  const { home, away, homeColor, awayColor, label } = match;
  const size = Math.min(base, max / font.getAdvanceWidth(home + "–" + away, 1));
  const dash = font.getAdvanceWidth("–", size);
  const left =
    (width - font.getAdvanceWidth(home, size) - dash - font.getAdvanceWidth(away, size)) / 2;
  const mid = left + font.getAdvanceWidth(home, size);
  if (label) line(label, width / 2, y - 94, 34, muted);
  line(home, left, y, size, homeColor, "left");
  line("–", mid, y, size, muted, "left");
  line(away, mid + dash, y, size, awayColor, "left");
}

/** A linked landscape card has no QR. Keep both score slots readable in a small unfurl. */
function socialArtwork(
  result: GetPublicResultResponse["result"],
  locale: GraphicInput["locale"],
  font: Font,
  hasCrests: readonly boolean[],
) {
  const copy = graphicCopy({ result, locale, format: "social" });
  const { line, title, paths } = graphicCanvas(font, false);
  const width = 1200;
  const edge = 64;
  const two = copy.matches.length === 2;
  paths.push(`<rect width="${width}" height="630" fill="${ink}" fill-opacity=".38"/>`);
  title(result.competitionName, edge, 83, 816, 48, "left");
  line("Futrob", 969, 101, 54, paper, "left");
  for (const y of [150, 497]) {
    paths.push(
      `<path d="M${edge} ${y}H${width - edge}" stroke="${muted}" stroke-opacity=".4" stroke-width="2"/>`,
    );
  }
  const crests = [result.home, result.away].map((team, i) => {
    const x = i === 0 ? 248 : width - 248;
    const y = 270;
    const size = 168;
    if (hasCrests[i]) {
      paths.push(crestBacking(x, y, size));
    } else {
      const initials = teamInitials(team.name);
      paths.push(
        `<circle cx="${x}" cy="${y}" r="84" fill="${oklchToHex(PALETTE["gray-dark"])}" stroke="${oklchToHex(PALETTE.slate)}" stroke-width="3"/>`,
      );
      const fontSize = Math.min(68, 134 / font.getAdvanceWidth(initials, 1));
      line(initials, x, y + fontSize * 0.34, fontSize);
    }
    title(team.name, x, 421, 368, 48);
    return { left: x - size / 2, top: y - size / 2, size };
  });
  copy.matches.forEach((match, index) =>
    drawScore(font, line, match, width, two ? 302 + index * 158 : 380, two ? 106 : 192, 310),
  );
  line(
    copy.round,
    edge,
    574,
    Math.min(39, 450 / font.getAdvanceWidth(copy.round, 1)),
    muted,
    "left",
  );
  const status = copy.status!;
  const statusSize = Math.min(38, 570 / font.getAdvanceWidth(status, 1));
  line(
    status,
    width - edge - font.getAdvanceWidth(status, statusSize),
    574,
    statusSize,
    lime,
    "left",
  );
  return { crests, logo: { left: 898, top: 55 }, trophy: null, svg: paths.join("") };
}

/** Only paths made from the bundled font reach SVG. Names and URLs are never markup. */
export function resultArtwork(input: GraphicInput, font: Font, hasCrests: readonly boolean[]) {
  const story = input.format === "story";
  const { result } = input;
  if (input.format === "social") {
    if (!("score" in result)) throw new TypeError("Social cards require an official result");
    return socialArtwork(result, input.locale, font, hasCrests);
  }
  if ("champion" in result)
    return championArtwork(result, input.locale, story, font, !!hasCrests[0]);
  if ("rows" in result) return standingsArtwork(result, input.locale, story, font, hasCrests);
  const copy = graphicCopy({ ...input, result });
  const two = copy.matches.length === 2;
  const edge = story ? 84 : 72;
  const crestSize = story ? 192 : 168;
  const crestY = story ? 716 : copy.kickoff ? 580 : 590;
  const centers = story ? [306, 774] : [216, 864];
  const { line, title, paths, footer } = graphicCanvas(font, story);
  title(result.competitionName, 540, story ? 470 : 336, 1080 - 2 * edge, story ? 72 : 68);
  line(copy.round, 540, story ? 602 : 461, 44, muted);
  const crests = [result.home, result.away].map((team, index) => {
    const x = centers[index]!;
    if (hasCrests[index]) {
      paths.push(crestBacking(x, crestY, crestSize));
    } else {
      const initials = teamInitials(team.name);
      paths.push(
        `<circle cx="${x}" cy="${crestY}" r="${crestSize / 2}" fill="${oklchToHex(PALETTE["gray-dark"])}" stroke="${oklchToHex(PALETTE.slate)}" stroke-width="3"/>`,
      );
      line(initials, x, crestY + 21, 60);
    }
    title(team.name, x, story ? 892 : copy.kickoff ? 728 : 760, story ? 424 : 288, story ? 48 : 44);
    return { left: x - crestSize / 2, top: crestY - crestSize / 2, size: crestSize };
  });
  copy.matches.forEach((match, i) => {
    const y = story ? (two ? 1100 + i * 152 : 1160) : two ? 637 + i * 158 : 680;
    const max = story ? 780 : 340;
    const base = two ? (story ? 112 : 108) : story ? 216 : 176;
    drawScore(font, line, match, 1080, y, base, max);
  });
  if (copy.kickoff) {
    const { date, time, zone } = copy.kickoff;
    line("VS", 540, story ? 762 : 658, story ? 96 : 130, muted);
    line(date, 540, story ? 1056 : 814, story ? 64 : 48);
    const timeSize = story ? 144 : 92;
    const zoneSize = story ? 54 : 44;
    const timeWidth = font.getAdvanceWidth(time, timeSize);
    const zoneWidth = font.getAdvanceWidth(zone, zoneSize);
    const x = (1080 - timeWidth - zoneWidth - 32) / 2;
    const y = story ? 1220 : 906;
    line(time, x, y, timeSize, lime, "left");
    line(zone, x + timeWidth + 32, y, zoneSize, muted, "left");
  } else {
    const statusY = story ? 1331 : 925;
    const statusSize = Math.min(42, (1080 - 2 * edge - 70) / font.getAdvanceWidth(copy.status, 1));
    const checkX = (1080 - font.getAdvanceWidth(copy.status, statusSize)) / 2 - 35;
    paths.push(
      `<g transform="translate(${checkX} ${statusY - 14})"><circle r="19" fill="${lime}"/><path d="M-9 0l6 6 12-13" stroke="${ink}" stroke-width="5" fill="none"/></g>`,
    );
    line(copy.status, 566, statusY, statusSize);
  }
  return {
    crests,
    trophy: { left: 475, top: story ? 250 : 96 },
    ...footer(result.url, copy.scan, !!copy.kickoff),
  };
}
