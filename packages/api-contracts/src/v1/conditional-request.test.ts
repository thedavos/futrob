import { describe, expect, it } from "vite-plus/test";
import { forbidsStorage, ifNoneMatchSatisfied, weakEtag } from "./conditional-request.ts";

describe("conditional requests", () => {
  const etag = weakEtag("abc123");

  it("formats a weak validator and rejects tags that would break the header", () => {
    expect(etag).toBe('W/"abc123"');
    expect(() => weakEtag('a"b')).toThrow();
    expect(() => weakEtag("a b")).toThrow();
  });

  it("matches with weak comparison, lists and the wildcard", () => {
    expect(ifNoneMatchSatisfied('W/"abc123"', etag)).toBe(true);
    expect(ifNoneMatchSatisfied('"abc123"', etag)).toBe(true);
    expect(ifNoneMatchSatisfied('W/"other", W/"abc123"', etag)).toBe(true);
    expect(ifNoneMatchSatisfied("*", etag)).toBe(true);
  });

  it("never matches a missing, different or malformed validator", () => {
    expect(ifNoneMatchSatisfied(null, etag)).toBe(false);
    expect(ifNoneMatchSatisfied('W/"abc12"', etag)).toBe(false);
    expect(ifNoneMatchSatisfied("abc123", etag)).toBe(false);
    expect(ifNoneMatchSatisfied('W/"abc123"', null)).toBe(false);
  });

  it("detects no-store among other directives", () => {
    expect(forbidsStorage("no-store")).toBe(true);
    expect(forbidsStorage("private, no-store")).toBe(true);
    expect(forbidsStorage("private, no-cache")).toBe(false);
    expect(forbidsStorage(null)).toBe(false);
  });
});
