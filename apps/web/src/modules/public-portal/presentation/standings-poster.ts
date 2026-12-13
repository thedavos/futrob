import type { PublicStandingTableDto } from "@futrob/api-contracts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { standingsTimestamp } from "./public-portal-summary-model.ts";
import {
  drawTeamCrest,
  renderPoster,
  type Pen,
  type PosterFrame,
  label,
  nameLines,
  muted,
  lime,
  ink,
  panel,
  white,
  line,
} from "./poster-frame.ts";

type Poster = Pick<PosterFrame, "url" | "competitionName" | "format"> & {
  readonly crests: readonly (HTMLImageElement | null)[];
  readonly table: PublicStandingTableDto;
  readonly updatedAt: string;
  readonly t: Translator;
};

// Preserve official order, top to bottom in each column. Never recalculate position or points.
function drawRows(
  ctx: Pen,
  { table, t, crests }: Poster,
  swiss: boolean,
  edge: number,
  top: number,
  bottom: number,
) {
  const { rows } = table;
  const signed = getNumberFormat(t.locale, { signDisplay: "exceptZero" });
  const columns = Math.ceil(Math.sqrt(rows.length / 16));
  const perColumn = Math.ceil(rows.length / columns);
  const gap = 20;
  const width = (1080 - edge * 2 - gap * (columns - 1)) / columns;
  const scale = width / 936;
  const header = columns > 1 ? 58 : 46;
  const pitch = ((bottom - top) / scale - header) / perColumn;
  const size = Math.min(columns > 1 ? 50 : 36, pitch * 0.7);
  const headings = [
    "#",
    t("standings.col.team"),
    t("standings.col.played"),
    t(swiss ? "standings.col.buchholz" : "standings.col.goalDifference"),
    t("standings.col.points"),
  ];
  const badgeSize = Math.min(54, pitch * 0.61);
  const nameX = 104 + badgeSize + 16;
  const centers = [46, nameX, 656, 766, 878];
  for (let col = 0; col < columns; col++) {
    ctx.save();
    ctx.translate(edge + col * (width + gap), top);
    ctx.scale(scale, scale);
    for (const [i, text] of headings.entries()) {
      label(
        ctx,
        text.toLocaleUpperCase(t.locale),
        centers[i]!,
        header * 0.36,
        columns > 1 ? 40 : 28,
        i === 1 ? 460 : 91,
        i === 4 ? lime : muted,
        i === 1 ? "left" : "center",
      );
    }
    const slice = rows.slice(col * perColumn, (col + 1) * perColumn);
    for (const [i, row] of slice.entries()) {
      const y = header + (i + 0.5) * pitch;
      const h = pitch - Math.min(6, pitch * 0.08);
      ctx.fillStyle = panel;
      ctx.beginPath();
      ctx.roundRect(0, y - h / 2, 936, h, Math.min(13, h * 0.2));
      ctx.fill();
      const first = row.position === 1;
      ctx.fillStyle = first ? lime : line;
      ctx.beginPath();
      ctx.roundRect(0, y - h / 2, 84, h, [Math.min(13, h * 0.2), 0, 0, Math.min(13, h * 0.2)]);
      ctx.fill();
      label(ctx, String(row.position), 42, y, size, 72, first ? ink : white);
      drawTeamCrest(
        ctx,
        row.teamName,
        crests[col * perColumn + i],
        104 + badgeSize / 2,
        y,
        badgeSize,
      );
      const note = [
        row.withdrawn ? t("standings.swiss.withdrawn") : "",
        row.pointsDeducted ? t("portal.standings.deducted", { count: row.pointsDeducted }) : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const noteWidth = note ? Math.min(220, note.length * 15) : 0;
      nameLines(
        ctx,
        row.teamName,
        nameX,
        y,
        Math.min(columns > 1 ? 50 : 37, pitch * 0.7),
        594 - nameX - noteWidth,
        "left",
        h * 0.9,
      );
      if (note) label(ctx, note, 595, y, Math.min(26, size), noteWidth - 8, muted, "right");
      label(ctx, String(row.played), 656, y, size, 85, muted);
      label(
        ctx,
        swiss ? String(row.buchholz ?? "–") : signed.format(row.goalDifference),
        766,
        y,
        size,
        104,
      );
      label(
        ctx,
        String(row.points),
        878,
        y,
        Math.min(columns > 1 ? 54 : 48, pitch * 0.71),
        98,
        lime,
      );
    }
    ctx.restore();
  }
}

export function renderStandingsPoster(poster: Poster, signal: AbortSignal) {
  const { t, table, format, competitionName, url, updatedAt } = poster;
  const swiss = table.stageKind === "swiss" || table.rows.some((row) => row.buchholz !== undefined);
  const group = table.groupLabel
    ? t("standings.group.title", { label: table.groupLabel })
    : swiss
      ? t("competitionRules.stage.swiss")
      : table.stageKind === "league"
        ? t("competitionRules.stage.league")
        : null;
  return renderPoster(
    {
      format,
      dense: table.rows.length > 12,
      url,
      competitionName,
      title: t("portal.standingsShare.posterTitle"),
      subtitle: [group, t("portal.header.teams", { count: table.rows.length })]
        .filter(Boolean)
        .join(" · ")
        .toLocaleUpperCase(t.locale),
      detail: t("standings.table.updated", { time: standingsTimestamp(updatedAt, t.locale) }),
      scan: t("portal.standingsShare.scan"),
      draw: (ctx, edge, top, bottom) => drawRows(ctx, poster, swiss, edge, top, bottom),
    },
    signal,
  );
}
