import { describe, expect, it } from "vite-plus/test";

import { Panic, assertNever } from "./panic.ts";

describe("assertNever", () => {
  it("throws Panic with the unexpected value", () => {
    // SAFETY: Tests the runtime branch that TypeScript's never type forbids at compile time.
    const unexpected = "oops" as never;
    expect(() => assertNever(unexpected, "Unsupported ranking kind")).toThrow(Panic);
    expect(() => assertNever(unexpected, "Unsupported ranking kind")).toThrow(
      "Unsupported ranking kind: oops",
    );
  });
});
