import { describe, expect, it } from "vite-plus/test";
import { normalizeGameAccountIdentifier } from "./player-game-account.ts";

describe("normalizeGameAccountIdentifier", () => {
  it.each([
    ["PlayerOne", "playerone"],
    ["  player one  ", "player one"],
  ])("normalizes %s to %s", (identifier, expected) => {
    expect(normalizeGameAccountIdentifier(identifier)).toBe(expected);
  });
});
