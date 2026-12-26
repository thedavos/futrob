// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  CARD_THEMES,
  cardPalette,
  drawPlayerCard,
  type CardLayout,
  type PlayerCardArt,
} from "./player-card-art.ts";
import { cardFileName, loadCardCrest, shareOrDownload } from "./player-card-export.ts";
import { radarOutline, radarPoint } from "./radar-geometry.ts";

const file = new File(["png"], "futrob-davos282.png", { type: "image/png" });
const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:card");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  click.mockClear();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "canShare");
});

function supportSharing(share: () => Promise<void>, canShare = true) {
  Object.assign(navigator, { share: vi.fn(share), canShare: () => canShare });
}

describe("sharing the player card", () => {
  it("shares the file where the device accepts it", async () => {
    supportSharing(() => Promise.resolve());
    expect(await shareOrDownload(file, "Card")).toBe("shared");
    expect(navigator.share).toHaveBeenCalledWith({ files: [file], title: "Card" });
    expect(click).not.toHaveBeenCalled();
  });

  it("does not download after the player closes the share sheet", async () => {
    supportSharing(() => Promise.reject(new DOMException("closed", "AbortError")));
    expect(await shareOrDownload(file, "Card")).toBe("dismissed");
    expect(click).not.toHaveBeenCalled();
  });

  it("downloads without native sharing, without file support or when sharing fails", async () => {
    expect(await shareOrDownload(file, "Card")).toBe("downloaded");
    supportSharing(() => Promise.resolve(), false);
    expect(await shareOrDownload(file, "Card")).toBe("downloaded");
    supportSharing(() => Promise.reject(new DOMException("blocked", "NotAllowedError")));
    expect(await shareOrDownload(file, "Card")).toBe("downloaded");
    expect(click).toHaveBeenCalledTimes(3);
  });

  it("names the file after the gamertag with safe characters", () => {
    expect(cardFileName("Dávos 282/_x")).toBe("futrob-davos-282-x.png");
    expect(cardFileName("選手")).toBe("futrob-player.png");
  });

  it("asks no network for a crest outside EA", async () => {
    expect(await loadCardCrest(null)).toBeNull();
    expect(await loadCardCrest("https://example.test/crest.png")).toBeNull();
  });
});

const art: PlayerCardArt = {
  gamertag: "davos282",
  club: "Cuervos FC1",
  initials: "CF",
  position: "Delantero",
  rating: "71",
  ratingLabel: "Valoración Futrob",
  attributes: ["Ataque", "Pase", "Defensa", "Impacto", "Disciplina"].map((label, i) => ({
    label,
    score: i === 2 ? null : 60 + i,
  })),
  stats: [
    { label: "Partidos", value: "12" },
    { label: "Goles", value: "9" },
    { label: "Asistencias", value: "—" },
  ],
  period: "2–30 ago 2026",
  sample: "Muestra: 12 partidos",
};

/** Records the words painted; every glyph measures half its font size. */
function recordingContext() {
  const words: string[] = [];
  const state = { font: "" };
  const context = new Proxy(state, {
    get: (target, name) => {
      if (name === "measureText") {
        return (value: string) => ({
          width: (value.length * Number(/(\d+)px/.exec(target.font)?.[1] ?? 0)) / 2,
        });
      }
      if (name === "fillText") return (value: string) => words.push(value);
      return name in target ? Reflect.get(target, name) : () => undefined;
    },
  });
  // eslint-disable-next-line typescript/consistent-type-assertions -- jsdom has no 2D context
  return { context: context as unknown as CanvasRenderingContext2D, words };
}

describe("drawing the player card", () => {
  it.each<CardLayout>(["radar", "bars"])("prints exactly the reviewed data (%s)", (layout) => {
    const { context, words } = recordingContext();
    drawPlayerCard(context, art, { theme: "graphite", layout, crest: null });
    expect([...words].sort()).toEqual(
      [
        art.gamertag,
        art.club,
        art.initials,
        art.position,
        art.rating,
        art.ratingLabel,
        ...art.attributes.flatMap(({ label, score }) => [label, score === null ? "—" : `${score}`]),
        ...art.stats.flatMap(({ label, value }) => [label, value]),
        art.period,
        art.sample,
        "Futrob",
      ].sort(),
    );
  });

  it("shortens a name that does not fit", () => {
    const { context, words } = recordingContext();
    drawPlayerCard(
      context,
      { ...art, club: "Un club con un nombre larguísimo que no cabe" },
      { theme: "lime", layout: "radar", crest: null },
    );
    expect(words.some((word) => word.startsWith("Un club") && word.endsWith("…"))).toBe(true);
  });

  it("resolves every theme from the product tokens", () => {
    for (const theme of CARD_THEMES) {
      for (const value of Object.values(cardPalette(theme)))
        expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(cardPalette("graphite").accent).toBe("#caff35");
  });

  it("never closes a radar over a missing score", () => {
    const center = { x: 0, y: 0 };
    expect(radarOutline([10, 20, 30, 40, 50], center, 100)).toMatchObject({ closed: true });
    const gap = radarOutline([10, null, 30, 0, 50], center, 100);
    expect(gap.closed).toBe(false);
    expect(gap.points).toHaveLength(4);
    expect(radarPoint(center, 100, 0, 5, 50).y).toBeCloseTo(-50);
  });
});
