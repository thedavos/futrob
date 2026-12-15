// @vitest-environment jsdom

import { StrictMode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

let cleanSessionStores: (() => void) | undefined;

afterEach(() => {
  cleanup();
  cleanSessionStores?.();
  cleanSessionStores = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("authClient session resource", () => {
  it("deduplicates the initial session request when mounted under StrictMode", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        session: { id: "session-1" },
        user: { id: "actor-1" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.resetModules();
    const [{ authClient }, { cleanStores }] = await Promise.all([
      import("./auth-client.ts"),
      import("nanostores"),
    ]);
    // The Better Auth atoms proxy only exposes stores by name.
    cleanSessionStores = () => cleanStores(authClient.$store.atoms.session);

    function SessionProbe() {
      const session = authClient.useSession();
      return <p>{session.isPending ? "Comprobando" : session.data?.user.id}</p>;
    }

    const subscribe = vi.spyOn(window, "addEventListener");
    const unsubscribe = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(
      <StrictMode>
        <SessionProbe />
      </StrictMode>,
    );

    expect(await screen.findByText("actor-1")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const channel = subscribe.mock.calls.find(([event]) => event === "storage");
    expect(channel).toBeDefined();
    unmount();
    cleanSessionStores();
    cleanSessionStores = undefined;
    expect(unsubscribe).toHaveBeenCalledWith("storage", channel![1]);
  });
});
