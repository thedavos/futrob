import { describe, expect, it } from "vite-plus/test";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import {
  portalHead,
  portalResultHead,
  portalOrganizationHead,
  portalSectionAt,
  portalTeamHead,
} from "./public-portal-meta.ts";

import { portalRefFixture, publicResultFixture } from "./public-portal.fixtures.ts";

const t = createTranslator("es");
const ref = { organizationSlug: "liga-norte", competitionKey: "copa-1" };
const competition = { name: "Copa Barranco", coverPreset: "league" as const };

function metaContent(head: { readonly meta: readonly object[] }, key: string): string | undefined {
  const tag = head.meta.find(
    (meta) =>
      ("name" in meta && meta.name === key) || ("property" in meta && meta.property === key),
  );
  return tag && "content" in tag && typeof tag.content === "string" ? tag.content : undefined;
}

describe("portal head", () => {
  it("titles each section and points the canonical and og:url at that section", () => {
    const head = portalHead({
      origin: "https://futrob.com",
      ref,
      competition,
      section: "standings",
      t,
    });

    expect(head.meta[0]).toEqual({ title: "Tabla · Copa Barranco | Futrob" });
    expect(head.links).toEqual([
      { rel: "canonical", href: "https://futrob.com/liga-norte/copa-1/standings" },
    ]);
    expect(metaContent(head, "og:url")).toBe("https://futrob.com/liga-norte/copa-1/standings");
    expect(metaContent(head, "og:title")).toBe("Tabla · Copa Barranco | Futrob");
    expect(metaContent(head, "description")).toContain("Copa Barranco");
  });

  it("uses the competition name alone on the cover and previews with its absolute cover image", () => {
    const head = portalHead({ origin: "https://futrob.com", ref, competition, section: null, t });

    expect(head.meta[0]).toEqual({ title: "Copa Barranco | Futrob" });
    expect(head.links[0]?.href).toBe("https://futrob.com/liga-norte/copa-1");
    expect(metaContent(head, "og:image")).toMatch(/^https:\/\/futrob\.com\/.+|^data:/);
    expect(metaContent(head, "og:image")).toBe(metaContent(head, "twitter:image"));
    expect(metaContent(head, "og:image:alt")).toBe("Copa Barranco");
  });

  it("previews with the uploaded cover and claims no pixel size it does not know", () => {
    const uploaded =
      "https://futrob.com/media/public/organizations/liga-norte/competitions/copa-1/cover?v=3";
    const head = portalHead({
      origin: "https://futrob.com",
      ref,
      competition: { ...competition, coverImageUrl: uploaded },
      section: "teams",
      t,
    });

    expect(metaContent(head, "og:image")).toBe(uploaded);
    expect(metaContent(head, "twitter:image")).toBe(uploaded);
    expect(metaContent(head, "og:image:width")).toBeUndefined();
    expect(metaContent(head, "og:image:height")).toBeUndefined();
  });

  it("falls back to the absolute preset illustration with its size when no cover was uploaded", () => {
    const head = portalHead({
      origin: "https://futrob.com",
      ref,
      competition: { ...competition, coverImageUrl: null },
      section: null,
      t,
    });

    expect(metaContent(head, "og:image")).toMatch(/^https:\/\/futrob\.com\/.+|^data:/);
    expect(metaContent(head, "og:image:width")).toBe("1254");
  });
});

describe("organization head", () => {
  const organization = { slug: "liga-norte", name: "Liga Norte", logoUrl: null };

  it("titles the page with the organization and points canonical at its public URL", () => {
    const head = portalOrganizationHead({ origin: "https://futrob.com", organization, t });

    expect(head.meta[0]).toEqual({ title: "Liga Norte | Futrob" });
    expect(head.links).toEqual([{ rel: "canonical", href: "https://futrob.com/liga-norte" }]);
    expect(metaContent(head, "og:url")).toBe("https://futrob.com/liga-norte");
    expect(metaContent(head, "description")).toContain("Liga Norte");
    expect(metaContent(head, "og:image")).toBe("https://futrob.com/og/futrob-default.png");
    expect(metaContent(head, "twitter:image")).toBe("https://futrob.com/og/futrob-default.png");
  });

  it("previews with the uploaded logo when there is one", () => {
    const logoUrl = "https://futrob.com/media/public/organizations/liga-norte/logo?v=2";
    const head = portalOrganizationHead({
      origin: "https://futrob.com",
      organization: { ...organization, logoUrl },
      t,
    });

    expect(metaContent(head, "og:image")).toBe(logoUrl);
    expect(metaContent(head, "twitter:image")).toBe(logoUrl);
    expect(metaContent(head, "twitter:card")).toBe("summary");
  });
});

describe("team head", () => {
  it("names team and competition and points canonical at the team page", () => {
    const head = portalTeamHead({
      origin: "https://futrob.com",
      ref,
      teamRef: "Zk3pQ9wX1aB2",
      teamName: "Barranco FC",
      competition: { ...competition, coverImageUrl: null },
      t,
    });

    expect(head.meta[0]).toEqual({ title: "Barranco FC · Copa Barranco | Futrob" });
    expect(head.links).toEqual([
      { rel: "canonical", href: "https://futrob.com/liga-norte/copa-1/teams/Zk3pQ9wX1aB2" },
    ]);
    expect(metaContent(head, "og:url")).toBe(
      "https://futrob.com/liga-norte/copa-1/teams/Zk3pQ9wX1aB2",
    );
    expect(metaContent(head, "og:title")).toBe("Barranco FC · Copa Barranco | Futrob");
    expect(metaContent(head, "description")).toContain("Barranco FC");
    expect(metaContent(head, "og:image")).toMatch(/^https:\/\/futrob\.com\/.+|^data:/);
  });
});

describe("portalSectionAt", () => {
  it("reads the section from the pathname, ignoring a trailing slash", () => {
    expect(portalSectionAt(ref, "/liga-norte/copa-1/")).toBe("cover");
    expect(portalSectionAt(ref, "/liga-norte/copa-1/rules")).toBe("rules");
    expect(portalSectionAt(ref, "/liga-norte/otra/rules")).toBeNull();
  });
});

describe("result link preview", () => {
  const data = { ref: portalRefFixture, result: publicResultFixture };
  it.each([
    ["es", "Partido"],
    ["en", "Match"],
  ] as const)("links one localized %s card to the stable public result", (locale, slot) => {
    const head = portalResultHead(
      { ...data, socialPreview: true },
      locale,
      createTranslator(locale),
    );
    const { url, version, ref } = data.result;
    const image = `https://futrob.com/media/public/organizations/liga-norte/competitions/cmp_apertura/results/${ref}/social.png?locale=${locale}&v=${version}`;
    expect(metaContent(head, "og:url")).toBe(url);
    expect(head.links).toEqual([{ rel: "canonical", href: url }]);
    expect(metaContent(head, "og:image")).toBe(image);
    expect(metaContent(head, "og:image:type")).toBe("image/png");
    expect(metaContent(head, "og:image:width")).toBe("1200");
    expect(metaContent(head, "og:image:height")).toBe("630");
    expect(metaContent(head, "twitter:image")).toBe(image);
    const alt = metaContent(head, "og:image:alt");
    expect(alt).toContain(`${slot} 1 · Atlético Norte 2–1 Real Sur`);
    expect(alt).toContain(`${slot} 2 · Atlético Norte 0–3 Real Sur`);
    expect(metaContent(head, "twitter:image:alt")).toBe(alt);
  });
  it("inherits the site image without an explicit opt-in", () => {
    const head = portalResultHead(data, "es", t);
    expect(metaContent(head, "og:image")).toBeUndefined();
    expect(metaContent(head, "twitter:image")).toBeUndefined();
  });
});
