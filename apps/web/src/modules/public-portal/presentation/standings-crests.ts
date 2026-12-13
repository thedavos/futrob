import { STANDINGS_GRAPHIC_PAGE_SIZE, type PublicStandingTableDto } from "@futrob/api-contracts";
import { getPublicStandingsCrests } from "../server/public-portal.functions.ts";
import type { PortalRef } from "./public-portal-model.ts";
import { createCrestLoader } from "./poster-crests.ts";

export async function readStandingsCrests(
  portalRef: PortalRef,
  table: PublicStandingTableDto,
  signal: AbortSignal,
) {
  const graphic = table.graphic;
  if (!graphic) return null;
  const urls: (string | null)[] = [];
  let page = 0;
  while (page < graphic.versions.length) {
    signal.throwIfAborted();
    const start = page * STANDINGS_GRAPHIC_PAGE_SIZE;
    const rows = table.rows.slice(start, start + STANDINGS_GRAPHIC_PAGE_SIZE);
    if (!rows.some((row) => row.teamRef)) {
      urls.push(...rows.map(() => null));
      page++;
      continue;
    }
    const read = await getPublicStandingsCrests({
      data: { ...portalRef, tableRef: graphic.ref, page },
      signal,
    });
    signal.throwIfAborted();
    if (read.status === "error") throw new Error("Standings crests unavailable");
    if (read.status !== "ready" || !read.data?.length) return null;
    for (const { version, badges } of read.data) {
      const remaining = table.rows.length - urls.length;
      if (
        version !== graphic.versions[page] ||
        badges.length !== Math.min(remaining, STANDINGS_GRAPHIC_PAGE_SIZE)
      )
        return null;
      for (const badge of badges) {
        if (!badge || badge.ref !== (table.rows[urls.length]?.teamRef ?? null)) return null;
        urls.push(badge.crestUrl);
      }
      page++;
    }
  }
  if (urls.length !== table.rows.length) return null;
  const images = await Promise.all(urls.map(createCrestLoader(signal)));
  signal.throwIfAborted();
  return images;
}
