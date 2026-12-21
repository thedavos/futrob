// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { buildEaClubCrestUrl } from "@futrob/ea-clubs";
import { needsLightBacking } from "./crest-contrast.ts";
import { ClubCrestAvatar } from "./club-crest-avatar.tsx";

describe("ClubCrestAvatar", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the crest image when imageUrl is present", () => {
    const { container } = render(
      <ClubCrestAvatar imageUrl="https://example.com/crest.png" name="Night Owls" />,
    );

    const image = container.querySelector('[data-slot="club-crest-image"]');
    expect(image).toBeTruthy();
    expect(image?.getAttribute("src")).toBe("https://example.com/crest.png");
    expect(image?.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("keeps EA artwork displayable when the CDN denies pixel access and recovers on replacement", () => {
    const original = buildEaClubCrestUrl("fc26", "99160122")!;
    const { container, rerender } = render(
      <ClubCrestAvatar name="Lobos de la Costa" imageUrl={original} />,
    );
    const image = () => container.querySelector("img")!;
    expect(new URL(image().src).searchParams.get("origin")).toBe(window.location.origin);
    fireEvent.error(image());
    expect(image().src).toBe(original);
    expect(image().crossOrigin).toBeNull();
    fireEvent.error(image());
    expect(container.textContent).toBe("LC");
    rerender(<ClubCrestAvatar name="Lobos de la Costa" imageUrl="/replacement.png" />);
    expect(image().getAttribute("src")).toBe("/replacement.png");
  });

  it("falls back to initials when imageUrl is null", () => {
    const { container } = render(<ClubCrestAvatar imageUrl={null} name="Night Owls" />);
    expect(container.textContent).toContain("NO");
  });

  it("falls back to initials when the crest fails to load", () => {
    const { container } = render(
      <ClubCrestAvatar imageUrl="https://example.com/broken.png" name="Night Owls" />,
    );
    const image = container.querySelector('[data-slot="club-crest-image"]');
    expect(image).toBeTruthy();
    if (image != null) {
      fireEvent.error(image);
    }
    expect(container.textContent).toContain("NO");
  });
});

describe("crest contrast against graphite", () => {
  const clear = [0, 0, 0, 0];
  const navy = [16, 21, 43, 255];
  const white = [244, 245, 249, 255];
  const gold = [255, 184, 38, 255];
  const backing = (...pixels: number[][]) =>
    needsLightBacking(new Uint8ClampedArray(pixels.flat()));

  it("adds a light backing for dark artwork, including thin translucent strokes", () => {
    expect(backing(clear, navy, clear, navy, navy, navy, gold)).toBe(true);
    expect(backing(clear, [18, 20, 28, 94], clear)).toBe(true);
  });

  it("ignores transparent padding and preserves crests with their own contrast", () => {
    expect(backing(clear, clear, clear, white)).toBe(false);
    expect(backing(navy, white, navy, gold)).toBe(false);
    expect(backing(clear, clear)).toBe(false);
  });
});
