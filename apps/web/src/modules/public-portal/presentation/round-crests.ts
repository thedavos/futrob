import { createCrestLoader } from "./poster-crests.ts";
import { readRoundMatches } from "./round-match.ts";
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
  const verified = await readRoundMatches({ source, timeZone }, signal);
  if (!verified) return null;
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
