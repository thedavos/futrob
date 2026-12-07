import { describe, expect, it } from "vite-plus/test";
import { publicMediaVersion } from "./public-media-version.ts";

describe("publicMediaVersion", () => {
  it("is the FNV-1a 32-bit hash of the key, as 8 hex digits", () => {
    expect(publicMediaVersion("")).toBe("811c9dc5");
    expect(publicMediaVersion("a")).toBe("e40c292c");
    expect(publicMediaVersion("foobar")).toBe("bf9cf968");
  });
});
