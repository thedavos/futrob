import { describe, expect, it } from "vite-plus/test";

import { initialsFromName, teamInitials } from "./initials-from-name.ts";

describe("initialsFromName", () => {
  it("builds one or two character initials", () => {
    expect(initialsFromName("Fera Enjaulada")).toBe("FE");
    expect(initialsFromName("Night")).toBe("NI");
    expect(initialsFromName("  ")).toBe("?");
  });
});

describe("teamInitials", () => {
  it("builds two-letter initials for multi-word and single-word names", () => {
    expect(teamInitials("Atlético Pumas")).toBe("AP");
    expect(teamInitials("Lobos de la Costa")).toBe("LC");
    expect(teamInitials("Lobos")).toBe("LO");
    expect(teamInitials("   ")).toBe("?");
  });
});
