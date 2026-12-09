// @vitest-environment jsdom

import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  beginIdentityChange,
  changeIdentity,
  ensureIdentityEpoch,
  listenForIdentityChanges,
  readIdentityEpoch,
} from "./identity-change.ts";

let now: number;
const clock = { now: () => new Date(now) };

/** What another tab would read from storage right now. */
function shared() {
  return readIdentityEpoch();
}

beforeEach(() => {
  now = Date.UTC(2026, 11, 9, 12);
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("identity changes shared between tabs", () => {
  it("marks the change pending before the request leaves and moves the epoch once it ends", async () => {
    const { epoch } = ensureIdentityEpoch(clock)!;
    let seenDuringRequest: ReturnType<typeof shared>;

    await changeIdentity(new QueryClient(), async () => {
      seenDuringRequest = shared();
    });

    expect(seenDuringRequest!).toEqual({ epoch, pending: true });
    const after = shared()!;
    expect(after.pending).toBe(false);
    expect(after.epoch).not.toBe(epoch);
  });

  it("leaves the epoch as it was when the server refused the change", async () => {
    const { epoch } = ensureIdentityEpoch(clock)!;

    await changeIdentity(
      new QueryClient(),
      async () => ({ error: { status: 401 } }),
      (result) => result.error.status === 401,
    );

    expect(shared()).toEqual({ epoch, pending: false });
  });

  it("counts a request that failed on the way as a change", async () => {
    const { epoch } = ensureIdentityEpoch(clock)!;

    await expect(
      changeIdentity(new QueryClient(), async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).rejects.toThrow("Failed to fetch");

    expect(shared()!.pending).toBe(false);
    expect(shared()!.epoch).not.toBe(epoch);
  });

  it("stays pending until every concurrent change has ended", () => {
    const first = beginIdentityChange(new QueryClient(), clock);
    const second = beginIdentityChange(new QueryClient(), clock);

    first.finish();
    expect(shared()!.pending).toBe(true);

    second.finish();
    expect(shared()!.pending).toBe(false);
  });

  it("settles a change whose tab closed mid-request as a change", () => {
    const { epoch } = ensureIdentityEpoch(clock)!;
    beginIdentityChange(new QueryClient(), clock);

    now += 60_000;
    expect(ensureIdentityEpoch(clock)).toEqual({ epoch, pending: true });

    now += 60_000;
    const settled = ensureIdentityEpoch(clock)!;
    expect(settled.pending).toBe(false);
    expect(settled.epoch).not.toBe(epoch);
  });

  it("writes the first epoch only for a session check, never while just reading", () => {
    expect(readIdentityEpoch()).toEqual({ epoch: null, pending: false });

    const first = ensureIdentityEpoch(clock)!;

    expect(first.epoch).toEqual(expect.any(String));
    expect(ensureIdentityEpoch(clock)).toEqual(first);
  });

  it("reports blocked storage as unknown", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage is blocked", "SecurityError");
    });

    expect(readIdentityEpoch()).toBeUndefined();
    expect(ensureIdentityEpoch(clock)).toBeUndefined();
  });

  it("purges this tab's cache when a change ends, not when it was refused", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["players", "me"], { name: "Ana Ruiz" });

    await changeIdentity(
      queryClient,
      async () => ({ refused: true }),
      (result) => result.refused,
    );
    expect(queryClient.getQueryData(["players", "me"])).toEqual({ name: "Ana Ruiz" });

    await changeIdentity(queryClient, async () => undefined);
    expect(queryClient.getQueryData(["players", "me"])).toBeUndefined();
  });
});

describe("hearing identity changes from other tabs", () => {
  it("hears a change once though both the channel and the storage event bring it", async () => {
    const heard = vi.fn();
    const stop = listenForIdentityChanges(heard);
    ensureIdentityEpoch(clock);
    const before = localStorage.getItem("futrob:identity-epoch");

    await changeIdentity(new QueryClient(), async () => undefined);
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith({ changed: true }));
    // Storage events only reach other documents; this one stands in for that tab's copy.
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "futrob:identity-epoch",
        oldValue: before,
        newValue: localStorage.getItem("futrob:identity-epoch"),
      }),
    );

    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it("ignores the first epoch ever written, which ends no change", () => {
    const heard = vi.fn();
    const stop = listenForIdentityChanges(heard);

    window.dispatchEvent(
      new StorageEvent("storage", { key: "futrob:identity-epoch", oldValue: null, newValue: "e1" }),
    );

    expect(heard).not.toHaveBeenCalled();
    stop();
  });

  it("announces a refused change as one that left the session alone", async () => {
    const heard = vi.fn();
    const stop = listenForIdentityChanges(heard);

    beginIdentityChange(new QueryClient(), clock).finish({ changed: false });

    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith({ changed: false }));
    stop();
  });

  it("hears another tab's change end when its pending marker goes, refused or not", () => {
    const heard = vi.fn();
    const stop = listenForIdentityChanges(heard);

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "futrob:identity-pending:t1",
        oldValue: String(now),
        newValue: null,
      }),
    );
    // A marker being written starts a change; it ends nothing.
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "futrob:identity-pending:t2",
        oldValue: null,
        newValue: String(now),
      }),
    );

    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith({ changed: false });
    stop();
  });
});
