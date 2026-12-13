import { describe, it, expect, vi } from "vite-plus/test";
import { buildEaClubCrestUrl } from "@futrob/ea-clubs";
import jsQR from "jsqr";
import sharp from "sharp";
import { graphicCopy, type GraphicInput } from "./result-artwork.ts";
import { renderResultGraphic } from "./node-result-graphic.ts";
import { standingsCopy, type StandingPage } from "./standings-artwork.ts";
import { ResultGraphics } from "./result-graphics.ts";

const input = {
  locale: "es",
  format: "feed",
  result: {
    ref: "a".repeat(22),
    version: "a".repeat(64),
    url:
      "https://futrob.app/liga-norte/ff4e03d9-9433-425f-b7e9-c7f9f9c79a94/results/" +
      "a".repeat(22),
    competitionName: "Liga Metropolitana de Clubes de la Región Central",
    home: { name: "Deportivo Internacional de San Martín", crestUrl: null },
    away: { name: "Lima FC", crestUrl: null },
    roundNumber: 7,
    stageKind: "playoffs",
    resultOrigin: "administrative_defeat",
    score: [
      { homeGoals: 12, awayGoals: 10 },
      { homeGoals: 0, awayGoals: 3 },
    ],
  },
} satisfies GraphicInput;
const missing = async () => null;

describe("official result PNG", () => {
  it.each([
    ["feed", 1350],
    ["story", 1920],
  ] as const)(
    "decodes %s, preserves the canonical QR after compression and renders deterministically",
    async (format, height) => {
      const model = { ...input, format };
      const { png } = await renderResultGraphic(model, missing);
      const metadata = await sharp(png).metadata();
      expect(metadata).toMatchObject({ format: "png", width: 1080, height });
      expect(metadata.exif).toBeUndefined();
      const resized = await sharp(png).resize(540).jpeg({ quality: 68 }).toBuffer();
      const { data, info } = await sharp(resized)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(
        input.result.url,
      );
      expect(png.equals((await renderResultGraphic(model, missing)).png)).toBe(true);
      expect(png.equals((await renderResultGraphic({ ...model, locale: "en" }, missing)).png)).toBe(
        false,
      );
    },
  );

  it("renders a deterministic localized landscape card for a two-leg result", async () => {
    const model = { ...input, format: "social" } as const;
    const { png } = await renderResultGraphic(model, missing);
    expect(await sharp(png).metadata()).toMatchObject({ format: "png", width: 1200, height: 630 });
    expect(graphicCopy(model)).toEqual(graphicCopy(input));
    expect(png.equals((await renderResultGraphic(model, missing)).png)).toBe(true);
    expect(png.equals((await renderResultGraphic({ ...model, locale: "en" }, missing)).png)).toBe(
      false,
    );
  });

  it("keeps score order and public attribution in both locales without an aggregate", () => {
    const es = graphicCopy(input);
    expect(es.round).toBe("Playoffs · Jornada 7");
    expect(es.status).toBe("Resultado oficial · Derrota administrativa");
    expect(es.matches).toMatchObject([
      { label: "Partido 1", home: "12", away: "10" },
      { label: "Partido 2", home: "0", away: "3" },
    ]);
    expect(graphicCopy({ ...input, locale: "en" }).matches[1]?.label).toBe("Match 2");
    const draw = graphicCopy({
      ...input,
      result: { ...input.result, score: [{ homeGoals: 0, awayGoals: 0 }] },
    });
    expect(draw.matches[0]?.homeColor).toBe(draw.matches[0]?.awayColor);
    expect(draw.matches[0]?.label).toBe("");
  });

  it("uses a decoded crest or falls back to the same initials for unsupported bytes", async () => {
    const crestUrl = buildEaClubCrestUrl("fc26", "123");
    const model = {
      ...input,
      result: { ...input.result, home: { ...input.result.home, crestUrl } },
    };
    const crest = await sharp({
      create: { width: 64, height: 32, channels: 3, background: "#b00055" },
    })
      .png()
      .toBuffer();
    const real = await renderResultGraphic(model, async (url) => (url ? crest : null));
    const broken = await renderResultGraphic(model, async () => Buffer.from("not an image"));
    const absent = await renderResultGraphic(model, missing);
    expect(broken.fallback).toBe(true);
    expect(real.fallback).toBe(false);
    expect(real.png.equals(broken.png)).toBe(false);
    expect(broken.png.equals(absent.png)).toBe(true);
  });
});

describe("champion PNG", () => {
  const result = {
    competitionName: input.result.competitionName,
    ref: "champion-ref",
    version: input.result.version,
    url: input.result.url.split("/results/")[0]!,
    champion: { name: input.result.home.name, crestUrl: buildEaClubCrestUrl("fc26", "123") },
  };
  it.each([
    ["feed", 1350, "es"],
    ["story", 1920, "en"],
  ] as const)(
    "decodes %s with a verified crest or the same initials after a failed crest read",
    async (format, height, locale) => {
      const model = { result, format, locale };
      const badge = await sharp({
        create: { width: 64, height: 64, channels: 3, background: "#dddddd" },
      })
        .png()
        .toBuffer();
      const reader = vi.fn(async () => badge);
      const real = await renderResultGraphic(model, reader);
      expect(reader).toHaveBeenCalledWith(result.champion.crestUrl);
      expect(real.fallback).toBe(false);
      const fallback = await renderResultGraphic(model, missing);
      const absent = await renderResultGraphic(
        { ...model, result: { ...result, champion: { ...result.champion, crestUrl: null } } },
        missing,
      );
      expect(fallback.fallback).toBe(true);
      expect(absent.png.equals(fallback.png)).toBe(true);
      expect(real.png.equals(fallback.png)).toBe(false);
      expect(await sharp(real.png).metadata()).toMatchObject({
        format: "png",
        width: 1080,
        height,
      });
      const jpeg = await sharp(real.png).resize(360).jpeg({ quality: 68 }).toBuffer();
      const { data, info } = await sharp(jpeg)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(result.url);
    },
  );
});

describe("official standings PNG", () => {
  const group: StandingPage = {
    version: input.result.version,
    competitionName: input.result.competitionName,
    url: input.result.url.replace("/results/", "/standings#table-"),
    page: 2,
    pages: 2,
    stageKind: "groups",
    groupLabel: "B",
    updatedAt: "2026-08-02T03:30:00Z",
    rows: [
      {
        position: 6,
        crestUrl: null,
        teamName: input.result.home.name,
        played: 4,
        goalDifference: 2,
        points: 3,
        pointsDeducted: 0,
        buchholz: null,
        withdrawn: false,
      },
      {
        position: 7,
        crestUrl: null,
        teamName: "Puerto Real",
        played: 3,
        goalDifference: -4,
        points: -2,
        pointsDeducted: 3,
        buchholz: null,
        withdrawn: true,
      },
    ],
  };
  it("preserves official ranks and net points, including withdrawals, and labels Swiss Buchholz", () => {
    expect(standingsCopy(group, "es")).toMatchObject({
      title: "Tabla oficial · Grupo B",
      metric: "DG",
      updated: expect.stringContaining("03:30 UTC"),
      rows: [
        { position: 6, metric: "+2", points: 3, note: "" },
        { position: 7, metric: "-4", points: -2, note: "Retirado · −3 pts" },
      ],
    });
    expect(
      standingsCopy(
        {
          ...group,
          stageKind: "swiss",
          groupLabel: null,
          rows: group.rows.map((row) => ({ ...row, buchholz: 12 })),
        },
        "en",
      ),
    ).toMatchObject({
      title: "Official standings · Swiss",
      metric: "BH",
      rows: [{ metric: "12" }, { note: "Withdrawn · −3 pts" }],
    });
  });
  it("deduplicates badge reads and retains each row's own initials on decode failure", async () => {
    const crestUrl = buildEaClubCrestUrl("fc26", "123")!;
    const result = { ...group, rows: group.rows.map((row) => ({ ...row, crestUrl })) };
    const model = { result, locale: "es", format: "feed" } as const;
    const bytes = await sharp({ create: { width: 40, height: 60, channels: 4, background: "red" } })
      .png()
      .toBuffer();
    const reader = vi.fn(async () => bytes);
    const actual = await renderResultGraphic(model, reader);
    expect(reader).toHaveBeenCalledExactlyOnceWith(crestUrl);
    expect(actual.fallback).toBe(false);
    const broken = await renderResultGraphic(model, async () => Buffer.from("bad PNG"));
    const absent = await renderResultGraphic({ ...model, result: group }, missing);
    expect(broken.fallback).toBe(true);
    expect(absent.fallback).toBe(false);
    expect(broken.png.equals(absent.png)).toBe(true);
    expect(actual.png.equals(absent.png)).toBe(false);
  });

  it.each([
    ["feed", 1350],
    ["story", 1920],
  ] as const)("links the %s page back to its group after forwarding", async (format, height) => {
    const { png } = await renderResultGraphic({ result: group, locale: "en", format }, missing);
    expect(await sharp(png).metadata()).toMatchObject({ format: "png", width: 1080, height });
    const compressed = await sharp(png).resize(360).jpeg({ quality: 68 }).toBuffer();
    const { data, info } = await sharp(compressed)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(group.url);
  });
});

describe("upcoming fixture PNG", () => {
  const { score: _score, resultOrigin: _origin, ...teams } = input.result;
  const fixture = {
    ...teams,
    scheduledStartAt: "2026-08-02T03:30:00Z",
    timeZone: "America/Lima",
    url: "https://futrob.test/cli-golden-path/abfbdb4e-1256-42dc-9f7e-7b83e4d45c43/calendar",
  };
  it("prints the competition day and UTC offset, including daylight saving and fractional offsets", () => {
    const copy = graphicCopy({ ...input, result: fixture });
    expect(copy).toMatchObject({
      matches: [],
      scan: "Ver calendario",
      kickoff: { time: "22:30", zone: "UTC-05:00", date: expect.stringMatching(/1 ago.*2026/) },
    });
    expect(copy.status).toBeUndefined();
    for (const [timeZone, time, zone] of [
      ["America/New_York", "23:30", "UTC-04:00"],
      ["Asia/Kathmandu", "09:15", "UTC+05:45"],
    ] as const) {
      const en = graphicCopy({ ...input, locale: "en", result: { ...fixture, timeZone } });
      expect(en).toMatchObject({ scan: "View calendar", kickoff: { time, zone } });
    }
  });
  it.each([
    ["feed", 1350],
    ["story", 1920],
  ] as const)("keeps the calendar QR readable in a forwarded %s", async (format, height) => {
    const { png } = await renderResultGraphic({ ...input, format, result: fixture }, missing);
    expect(await sharp(png).metadata()).toMatchObject({ format: "png", width: 1080, height });
    const jpeg = await sharp(png).resize(360).jpeg({ quality: 68 }).toBuffer();
    const { data, info } = await sharp(jpeg)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(fixture.url);
  });
});

describe("bounded PNG work", () => {
  it("joins identical renders, limits distinct work and evicts old entries", async () => {
    let now = 0;
    const render = vi.fn(async () => ({ png: Buffer.from("png"), fallback: true }));
    const cache = new ResultGraphics({ render }, { now: () => new Date(now) });
    const a = cache.get(input);
    const b = cache.get(input);
    const c = cache.get({ ...input, locale: "en" });
    expect(await cache.get({ ...input, format: "story" })).toBeNull();
    expect((await Promise.all([a, b, c])).map((entry) => entry?.cache)).toEqual([
      "miss",
      "joined",
      "miss",
    ]);
    expect(render).toHaveBeenCalledTimes(2);
    expect((await cache.get(input))?.cache).toBe("hit");
    now = 15000;
    expect((await cache.get(input))?.cache).toBe("miss");
    for (let i = 0; i < 64; i++)
      await cache.get({
        ...input,
        result: { ...input.result, version: i.toString(16).padStart(64, "0") },
      });
    expect((await cache.get(input))?.cache).toBe("miss");
    for (let i = 0; i < 30; i++) expect(cache.admit()).toBe(true);
    expect(cache.admit()).toBe(false);
    now += 1000;
    expect(cache.admit()).toBe(true);
  });

  it("releases capacity after a render failure", async () => {
    const render = vi
      .fn(async () => ({ png: Buffer.alloc(10), fallback: false }))
      .mockRejectedValueOnce(new Error("decode failed"));
    const cache = new ResultGraphics({ render }, { now: () => new Date(0) });
    await expect(cache.get(input)).rejects.toThrow("decode failed");
    expect((await cache.get(input))?.cache).toBe("miss");
  });
});
