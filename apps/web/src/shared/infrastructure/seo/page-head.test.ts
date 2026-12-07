import { describe, expect, it } from "vite-plus/test";
import { publicPageHead, siteSocialMeta } from "./page-head.ts";

function content(meta: readonly object[], key: string): string | undefined {
  const tag = meta.find(
    (tag) => ("name" in tag && tag.name === key) || ("property" in tag && tag.property === key),
  );
  return tag && "content" in tag && typeof tag.content === "string" ? tag.content : undefined;
}

describe("siteSocialMeta", () => {
  it("previews every page with the absolute default image until a route sets its own", () => {
    const meta = siteSocialMeta({
      origin: "https://futrob.app",
      ogLocale: "es_ES",
      title: "Futrob",
      description: "Competiciones FC Clubs",
      imageAlt: "Futrob",
    });

    expect(content(meta, "og:image")).toBe("https://futrob.app/og/futrob-default.png");
    expect(content(meta, "twitter:image")).toBe("https://futrob.app/og/futrob-default.png");
    expect(content(meta, "og:image:width")).toBe("1200");
    expect(content(meta, "og:image:height")).toBe("630");
    expect(content(meta, "twitter:card")).toBe("summary_large_image");
  });
});

describe("publicPageHead", () => {
  it("points the canonical and og:url at the absolute page URL and shares its copy", () => {
    const head = publicPageHead({
      origin: "https://futrob.app",
      path: "/pricing",
      title: "Precios | Futrob",
      description: "Planes Free, Pro y Liga.",
    });

    expect(head.links).toEqual([{ rel: "canonical", href: "https://futrob.app/pricing" }]);
    expect(head.meta[0]).toEqual({ title: "Precios | Futrob" });
    expect(content(head.meta, "description")).toBe("Planes Free, Pro y Liga.");
    expect(content(head.meta, "og:url")).toBe("https://futrob.app/pricing");
    expect(content(head.meta, "og:title")).toBe("Precios | Futrob");
    expect(content(head.meta, "og:description")).toBe("Planes Free, Pro y Liga.");
    expect(content(head.meta, "twitter:title")).toBe("Precios | Futrob");
  });
});
