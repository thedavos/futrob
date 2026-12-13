import { createCrestLoader } from "./poster-crests.ts";
import { readRoundMatch } from "./round-match.ts";
import type { RoundSource } from "./round-share-button.tsx";

export type RoundCrests = readonly {
  readonly home: HTMLImageElement | null;
  readonly away: HTMLImageElement | null;
}[];

export async function readRoundCrests(
  source: RoundSource,
  timeZone: string,
  signal: AbortSignal,
): Promise<RoundCrests | null> {
  // Keep the calendar's order and side even when names repeat or reads finish out of order.
  const verified = [];
  const entries = source.round.entries;
  const batch = 4;
  for (let start = 0; start < entries.length; start += batch) {
    signal.throwIfAborted();
    const matches = await Promise.all(
      entries
        .slice(start, start + batch)
        .map((_, offset) => readRoundMatch({ source, timeZone }, start + offset, signal)),
    );
    signal.throwIfAborted();
    for (const match of matches) {
      if (!match) return null;
      verified.push(match);
    }
  }
  const crest = createCrestLoader(signal);
  const rows = await Promise.all(
    verified.map(async ({ home, away }) => {
      const [left, right] = await Promise.all([crest(home.crestUrl), crest(away.crestUrl)]);
      return { home: left, away: right };
    }),
  );
  signal.throwIfAborted();
  return rows;
}
