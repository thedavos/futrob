"use client";

import { Activity, useCallback, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import * as stylex from "@stylexjs/stylex";
import type { ClockPort } from "@futrob/shared-kernel";
import { applyStyles, hasBrowserWindow, useExternalSync } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { authClient } from "@/modules/identity/auth-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  ensureIdentityEpoch,
  listenForIdentityChanges,
  purgeCachedIdentity,
  readIdentityEpoch,
} from "@/shared/presentation/query/identity-change.ts";
import { FailedScreen, PendingScreen } from "@/shared/presentation/status-screen.tsx";

const styles = stylex.create({
  // Nothing to read while the tab is hidden: covers the content without a message, so the
  // pending screen mounts (and starts its reveal delay) only once the tab is visible again.
  veil: {
    position: "fixed",
    inset: 0,
    zIndex: 100,
    backgroundColor: colors.background,
  },
});

/** A background check asks `get-session` at most this often; returns in between reuse it. */
export const SESSION_REVALIDATE_INTERVAL_MS = 60_000;

const systemClock: ClockPort = { now: () => new Date() };

/** Whose answers the cache holds, or `null` once the session is gone. */
type CacheOwner = string | null;

/** `hidden` is a hidden tab; `confirming` a visible one waiting for `get-session`. */
type GateStatus = "open" | "hidden" | "confirming" | "failed";

/** Who held the session during `epoch`, as last read by this tab, and when. */
type Verified = { readonly epoch: string; readonly userId: string | null; readonly at: number };

function initialStatus(): GateStatus {
  return hasBrowserWindow() && document.visibilityState === "hidden" ? "hidden" : "open";
}

function isVisible(): boolean {
  return document.visibilityState === "visible";
}

/**
 * Shows private content only while this tab knows who the session belongs to.
 *
 * Another tab can sign in, sign up or sign out while this one is hidden, and the notice may
 * never reach a suspended tab. Every such change goes through `changeIdentity`, which marks
 * it pending in storage before the request leaves and writes a new epoch when it ends. So
 * hiding the tab hides private content, and coming back reopens it in the same task when the
 * shared epoch is still the one this tab last confirmed with nothing pending; the session is
 * then checked again in the background. A new, missing or unreadable epoch, or a change still
 * running, keeps the content hidden until `get-session` answers. The same user gets the
 * screen back as it was; a different user, or none, gets an empty cache and a fresh tree.
 */
export function PrivateContentGate({
  children,
  clock = systemClock,
}: Readonly<{ children: ReactNode; clock?: ClockPort }>) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const session = authClient.useSession();
  const sessionUserId = session.data?.user.id ?? null;
  const [owner, setOwner] = useState<CacheOwner>(sessionUserId);
  const ownerRef = useRef<CacheOwner>(sessionUserId);
  const [status, setStatus] = useState<GateStatus>(initialStatus);
  // Closed because the tab was hidden, and no check started since.
  const awaitingVisible = useRef(status === "hidden");
  const attempt = useRef(0);
  const verified = useRef<Verified | null>(null);
  const revalidating = useRef(false);
  const focusBeforeHide = useRef<HTMLElement | null>(null);

  // Purges before the owner changes so the next tree never reads the previous user's answers.
  const adopt = useCallback(
    (next: CacheOwner) => {
      if (ownerRef.current === next) return;
      ownerRef.current = next;
      purgeCachedIdentity(queryClient);
      setOwner(next);
    },
    [queryClient],
  );

  const settle = useCallback(
    (confirmed: CacheOwner) => {
      if (confirmed !== ownerRef.current) {
        adopt(confirmed);
        authClient.$store.notify("$sessionSignal");
      }
      setStatus(isVisible() ? "open" : "hidden");
    },
    [adopt],
  );

  /**
   * The session's user, remembered with the epoch it belongs to when no identity change
   * overlapped the read. An epoch that moved during the read means its answer may predate
   * the change, so the read runs again.
   */
  const readSession = useCallback(async (): Promise<CacheOwner | undefined> => {
    for (let reads = 1; ; reads++) {
      const before = ensureIdentityEpoch(clock);
      const userId = await readSessionUserId();
      if (userId === undefined) return undefined;
      const after = readIdentityEpoch();
      const steady =
        before !== undefined &&
        after !== undefined &&
        !before.pending &&
        !after.pending &&
        after.epoch !== null &&
        before.epoch === after.epoch;
      verified.current = steady ? { epoch: after.epoch, userId, at: clock.now().getTime() } : null;
      const moved = before !== undefined && after !== undefined && before.epoch !== after.epoch;
      if (!moved || reads >= 3) return userId;
    }
  }, [clock]);

  const confirm = useCallback(async () => {
    const current = ++attempt.current;
    awaitingVisible.current = false;
    // A notice heard while hidden still checks, but behind the veil.
    setStatus(isVisible() ? "confirming" : "hidden");
    const confirmed = await readSession();
    if (current !== attempt.current) return;
    if (confirmed === undefined) {
      setStatus("failed");
      return;
    }
    settle(confirmed);
  }, [readSession, settle]);

  /**
   * Checks the session without closing the gate, at most once per interval. A revoked
   * session or another account closes it, cancels and purges the cache, and refreshes the
   * session store before anything reopens.
   */
  const revalidate = useCallback(async () => {
    const last = verified.current;
    if (revalidating.current) return;
    if (last && clock.now().getTime() - last.at < SESSION_REVALIDATE_INTERVAL_MS) return;
    revalidating.current = true;
    try {
      const confirmed = await readSession();
      // A failed check says nothing about who is signed in; the next one asks again.
      if (confirmed === undefined || confirmed === ownerRef.current) return;
      attempt.current++;
      awaitingVisible.current = false;
      flushSync(() => setStatus(isVisible() ? "confirming" : "hidden"));
      settle(confirmed);
    } finally {
      revalidating.current = false;
    }
  }, [clock, readSession, settle]);

  /** Whether the epoch this tab confirmed for its owner is still the shared one, untouched. */
  const stillVerified = useCallback(() => {
    const last = verified.current;
    if (last === null || last.userId !== ownerRef.current) return false;
    const shared = readIdentityEpoch();
    return shared !== undefined && !shared.pending && shared.epoch === last.epoch;
  }, []);

  const showAgain = useCallback(() => {
    if (!stillVerified()) {
      void confirm();
      return;
    }
    attempt.current++;
    awaitingVisible.current = false;
    // Commit now: the first frame back shows the screen, not a veil waiting for the network.
    flushSync(() => setStatus("open"));
    void revalidate();
  }, [confirm, revalidate, stillVerified]);

  useExternalSync(() => {
    function onVisibilityChange() {
      if (isVisible()) {
        showAgain();
        return;
      }
      attempt.current++;
      awaitingVisible.current = true;
      const active = document.activeElement;
      focusBeforeHide.current = active instanceof HTMLElement ? active : null;
      // Commit now: the frame shown when the tab comes back must already hide the content.
      flushSync(() => setStatus("hidden"));
      // Learn the current epoch while leaving, so coming back needn't wait for the network.
      void revalidate();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    const stopListening = listenForIdentityChanges(() => void confirm());
    // The tab may have come forward before this listener existed, and that event is gone.
    if (awaitingVisible.current && isVisible()) showAgain();
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stopListening();
    };
  }, [confirm, revalidate, showAgain]);

  // The session can also move on its own, e.g. after a sign-out broadcast from another tab.
  useExternalSync(() => {
    if (sessionUserId !== null) adopt(sessionUserId);
  }, [adopt, sessionUserId]);

  const open = status === "open" && sessionUserId !== null && sessionUserId === owner;

  useExternalSync(() => {
    if (!open) return;
    const previous = focusBeforeHide.current;
    focusBeforeHide.current = null;
    if (previous?.isConnected && document.activeElement === document.body) previous.focus();
  }, [open]);

  return (
    <>
      <Activity key={owner ?? "signed-out"} mode={open ? "visible" : "hidden"}>
        {children}
      </Activity>
      {status === "failed" ? (
        <FailedScreen
          description={t("auth.session.checkFailedDescription")}
          onRetry={() => void confirm()}
          placement="overlay"
          retryLabel={t("common.retry")}
          title={t("auth.session.checkFailed")}
        />
      ) : status === "hidden" ? (
        <div {...applyStyles(styles.veil)} />
      ) : open ? null : (
        <PendingScreen message={t("auth.session.checking")} placement="overlay" />
      )}
    </>
  );
}

/** The confirmed user, `null` when signed out, `undefined` when the check itself failed. */
async function readSessionUserId(): Promise<string | null | undefined> {
  try {
    const { data, error } = await authClient.getSession();
    if (error) return error.status === 401 ? null : undefined;
    return data?.user.id ?? null;
  } catch {
    return undefined;
  }
}
