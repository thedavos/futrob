import type { Font } from "opentype.js";
import type { PublicStandingTableDto, PublicStandingRowDto } from "@futrob/api-contracts";
import { teamInitials, graphicCanvas, ink, lime, muted, paper } from "./graphic-canvas.ts";

type Row = Pick<
  PublicStandingRowDto,
  "position" | "teamName" | "points" | "played" | "goalDifference"
> & {
  readonly crestUrl: string | null;
  readonly withdrawn: boolean;
  readonly pointsDeducted: number;
  readonly buchholz: number | null;
};
export type StandingPage = Pick<PublicStandingTableDto, "stageKind" | "groupLabel"> & {
  readonly competitionName: string;
  readonly version: string;
  readonly updatedAt: string;
  readonly url: string;
  readonly page: number;
  readonly pages: number;
  readonly rows: readonly Row[];
};

export const standingCrestSize = (story: boolean) => (story ? 80 : 68);

const labels = {
  es: {
    title: "Tabla oficial",
    group: "Grupo",
    swiss: "Suizo",
    team: "Equipo",
    played: "PJ",
    difference: "DG",
    points: "PTS",
    out: "Retirado",
    scan: "Ver tabla completa",
    updated: "Actualizada",
  },
  en: {
    title: "Official standings",
    group: "Group",
    swiss: "Swiss",
    team: "Team",
    played: "P",
    difference: "GD",
    points: "PTS",
    out: "Withdrawn",
    scan: "Full standings",
    updated: "Updated",
  },
};

export function standingsCopy(table: StandingPage, locale: keyof typeof labels) {
  const t = labels[locale];
  const swiss = table.stageKind === "swiss" || table.rows.some((row) => row.buchholz !== null);
  const stage = table.groupLabel ? t.group + " " + table.groupLabel : swiss ? t.swiss : null;
  const updated = new Intl.DateTimeFormat(locale === "es" ? "es-PE" : "en-US", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(table.updatedAt));
  return {
    title: stage ? t.title + " · " + stage : t.title,
    updated: updated + " UTC",
    metric: swiss ? "BH" : t.difference,
    rows: table.rows.map((row) => ({
      ...row,
      note: [
        row.withdrawn ? t.out : null,
        row.pointsDeducted ? "−" + row.pointsDeducted + " pts" : null,
      ]
        .filter(Boolean)
        .join(" · "),
      metric: swiss
        ? String(row.buchholz ?? "–")
        : (row.goalDifference > 0 ? "+" : "") + row.goalDifference,
    })),
  };
}

export function standingsArtwork(
  table: StandingPage,
  locale: keyof typeof labels,
  story: boolean,
  font: Font,
  hasCrests: readonly boolean[],
) {
  const t = labels[locale];
  const copy = standingsCopy(table, locale);
  const { edge, bottom, paths, line, title, footer } = graphicCanvas(font, story);
  const top = story ? 250 : 96;
  const right = 1080 - edge;
  const width = 1080 - 2 * edge;
  const fit = (text: string, max: number, size: number) =>
    Math.min(size, max / font.getAdvanceWidth(text, 1));
  // Keep the diagonal accent visible above the title without crossing the lettering.
  paths.push(
    `<defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="${ink}" stop-opacity="0"/><stop offset=".25" stop-color="${ink}" stop-opacity=".85"/><stop offset=".8" stop-color="${ink}" stop-opacity=".85"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></linearGradient></defs>`,
    `<rect width="1080" height="${top + (story ? 420 : 375)}" fill="url(#shade)"/>`,
  );
  title(table.competitionName, edge + 148, top + 62, width - 148, 60, "left");
  const heading = top + (story ? 245 : 192);
  line(copy.title, edge, heading, fit(copy.title, width - 170, 56), lime, "left");
  if (table.pages > 1) line(table.page + " / " + table.pages, right - 64, heading, 38, muted);
  const header = heading + (story ? 100 : 73);
  const size = standingCrestSize(story);
  const badgeX = edge + 98 + size / 2;
  const nameX = edge + 118 + size;
  const played = right - 290,
    metric = right - 177,
    points = right - 61;
  line("#", edge + 46, header, 36, muted);
  line(t.team, nameX, header, 36, muted, "left");
  line(t.played, played, header, 36, muted);
  line(copy.metric, metric, header, 36, muted);
  line(t.points, points, header, 36, muted);
  const available = bottom - 350 - header - 24;
  const height = Math.min(available / copy.rows.length, story ? 195 : 148);
  const nameWidth = played - nameX - 60;
  const crests = copy.rows.map((row, index) => {
    const y = header + 24 + height * index;
    const center = y + height / 2;
    const lead = row.position === 1;
    paths.push(
      `<rect x="${edge}" y="${y}" width="${width}" height="${height - 6}" rx="16" fill="${lead ? lime : paper}" fill-opacity="${lead ? ".14" : ".055"}"/>`,
    );
    const rank = String(row.position);
    line(rank, edge + 46, center + 14, fit(rank, 78, 46), lead ? lime : muted);
    const badgeY = Math.round(center - 3);
    if (hasCrests[index]) {
      paths.push(`<circle cx="${badgeX}" cy="${badgeY}" r="${size * 0.55}" fill="${paper}"/>`);
    } else {
      paths.push(
        `<path transform="translate(${badgeX} ${badgeY}) scale(${size / 72})" d="M0 -37L32 -29V-1Q32 23 0 37Q-32 23 -32 -1V-29Z" fill="${ink}" stroke="${muted}" stroke-width="2"/>`,
      );
      const initials = teamInitials(row.teamName);
      const fontSize = fit(initials, size * 0.69, size * 0.38);
      line(initials, badgeX, badgeY + fontSize * 0.27, fontSize);
    }
    if (row.note) {
      const name = row.teamName.trim();
      let short = name;
      if (font.getAdvanceWidth(name, 36) > nameWidth) {
        short = "";
        for (const { segment } of new Intl.Segmenter().segment(name)) {
          if (font.getAdvanceWidth(short + segment + "…", 36) > nameWidth) break;
          short += segment;
        }
        short += "…";
      }
      line(short, nameX, center - 5, fit(short, nameWidth, 42), paper, "left");
      line(row.note, nameX, center + 32, fit(row.note, nameWidth, 32), muted, "left");
    } else title(row.teamName, nameX, center - 3, nameWidth, 44, "left", 28);
    const games = String(row.played),
      net = String(row.points);
    line(games, played, center + 13, fit(games, 100, 42));
    line(row.metric, metric, center + 13, fit(row.metric, 116, 42));
    line(net, points, center + 16, fit(net, 112, 54), lime);
    return { left: badgeX - size / 2, top: badgeY - size / 2, size };
  });
  line(t.updated, edge, bottom - 272, 34, muted, "left");
  line(copy.updated, edge, bottom - 225, fit(copy.updated, 560, 36), paper, "left");
  return { crests, trophy: { left: edge, top }, ...footer(table.url, t.scan, true) };
}
