import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { calendarRoundLabel } from "./public-portal-model.ts";
import type { RoundCrests } from "./round-crests.ts";
import type { RoundSource } from "./round-share-button.tsx";
import type { GraphicProps } from "./use-result-graphic.ts";
import {
  renderPoster,
  type Pen,
  label,
  nameLines,
  drawTeamCrest,
  muted,
  white,
  lime,
  panel,
} from "./poster-frame.ts";

type Poster = {
  readonly crests: RoundCrests;
  readonly round: RoundSource["round"];
  readonly competitionName: string;
  readonly timeZone: string;
  readonly url: string;
  readonly format: GraphicProps["format"];
  readonly t: Translator;
};

type Match = Poster["round"]["entries"][number];

function scores(ctx: Pen, entry: Match, t: Translator, height: number) {
  if (entry.status !== "official") return;
  const origin = entry.resultOrigin && t(`portal.encounter.origin.${entry.resultOrigin}`);
  const pair = entry.score.length > 1;
  const size = Math.min(pair ? 47 : 65, height * (pair ? 0.29 : 0.48));
  const noteSize = Math.min(24, height * 0.18);
  const offset = origin ? -noteSize * 0.65 : 0;
  const half = Math.min(43, size * 0.8);
  for (const [i, slot] of entry.score.entries()) {
    const y = offset + (pair ? (i - 0.5) * size * 1.1 : 0);
    const { homeGoals: home, awayGoals: away } = slot;
    label(ctx, String(home), -half, y, size, half * 1.4, home > away ? lime : white);
    label(ctx, "–", 0, y, size * 0.75, half * 0.64, muted);
    label(ctx, String(away), half, y, size, half * 1.4, away > home ? lime : white);
  }
  if (origin)
    label(
      ctx,
      origin,
      0,
      offset + size * (pair ? 1.06 : 0.56) + noteSize * 0.45,
      noteSize,
      height < 98 ? 152 : 186,
      muted,
    );
}

// Use the same design coordinates per column, with every matchup in kickoff order.
function drawMatches(ctx: Pen, poster: Poster, edge: number, top: number, bottom: number) {
  const { round, timeZone, t } = poster;
  const count = round.entries.length;
  const columns = Math.max(1, Math.ceil(Math.sqrt(count / 11)));
  const rows = Math.ceil(count / columns);
  const gap = 20;
  const columnWidth = (1080 - edge * 2 - gap * (columns - 1)) / columns;
  const scale = columnWidth / 936;
  const pitch = (bottom - top) / rows;
  const date = getDateTimeFormat(t.locale, { timeZone, month: "short", day: "numeric" });
  const time = getDateTimeFormat(t.locale, {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  });
  for (const [index, entry] of round.entries.entries()) {
    const column = Math.floor(index / rows);
    const row = index % rows;
    const y = top + pitch * (row + 0.5);
    ctx.save();
    ctx.translate(edge + columnWidth / 2 + column * (columnWidth + gap), y);
    ctx.scale(scale, scale);
    const height = pitch / scale;
    const shieldSize = Math.min(height * 0.62, 74);
    const teamSize = columns > 1 ? Math.min(44, height * 0.44) : Math.min(39, height * 0.34);
    const gutter = height < 98 ? 84 : 100;
    const nameX = 468 - shieldSize - 33;
    ctx.fillStyle = panel;
    const h = height - Math.min(12, height * 0.07);
    ctx.beginPath();
    ctx.roundRect(-468, -h / 2, 936, h, Math.min(h / 6, 18));
    ctx.fill();
    for (const sign of [-1, 1]) {
      const team = sign < 0 ? entry.homeTeamName : entry.awayTeamName;
      const crest = sign < 0 ? poster.crests[index]?.home : poster.crests[index]?.away;
      const x = sign * (468 - shieldSize / 2 - 18);
      drawTeamCrest(ctx, team, crest, x, 0, shieldSize);
      nameLines(
        ctx,
        team,
        sign * nameX,
        0,
        teamSize,
        nameX - gutter,
        sign < 0 ? "left" : "right",
        h * 0.9,
      );
    }
    if (entry.status === "scheduled") {
      const at = new Date(entry.scheduledStartAt);
      const size = Math.min(49, height * 0.39);
      label(ctx, time.format(at), 0, -size * 0.32, size, 155, lime);
      label(ctx, date.format(at), 0, size * 0.61, size * 0.61, 156, muted);
    } else scores(ctx, entry, t, h);
    ctx.restore();
  }
}

export function renderRoundPoster(poster: Poster, signal: AbortSignal) {
  const { t, round, timeZone, competitionName, format, url } = poster;
  const fixture = round.entries[0]?.status === "scheduled";
  const kind = t(fixture ? "portal.roundShare.posterFixtures" : "portal.roundShare.posterResults");
  return renderPoster(
    {
      format,
      dense: round.entries.length > 10,
      competitionName,
      url,
      title: calendarRoundLabel(round, t),
      subtitle: kind.toLocaleUpperCase(t.locale),
      detail: fixture ? t("portal.header.timeZone", { zone: timeZone }) : undefined,
      scan: t("portal.roundShare.scan"),
      draw: (ctx, edge, top, bottom) => drawMatches(ctx, poster, edge, top, bottom),
    },
    signal,
  );
}
